import type { PoolClient } from "pg"
import { pool } from "../../db"

type QueryClient = Pick<PoolClient, "query">

type ReserveInput = {
  inventory_item_id: string
  location_id: string
  line_item_id?: string
  quantity: number
  allow_backorder?: boolean
  description?: string
  metadata?: Record<string, unknown>
}

// Inventory uses two explicit buckets:
// - stocked_quantity: units that can still be sold ("In stock" in Admin)
// - reserved_quantity: units held by placed orders
// Placing an order moves units from stocked -> reserved. Delivering consumes reserved.
export class LocationInventoryService {
  async availableForVariant(variantId: string, locationId?: string): Promise<number> {
    const links = await pool.query(`SELECT inventory_item_id, required_quantity FROM variant_inventory_item WHERE variant_id=$1`, [variantId])
    if (links.rows.length === 0) {
      const legacy = await pool.query(`SELECT stocked_quantity FROM inventory_level WHERE variant_id=$1`, [variantId])
      if (legacy.rows.length === 0) return Number.MAX_SAFE_INTEGER
      return Number(legacy.rows[0].stocked_quantity)
    }

    let minAvail = Number.MAX_SAFE_INTEGER
    for (const link of links.rows) {
      const required = Number(link.required_quantity)
      if (required <= 0) continue
      const level = locationId
        ? await pool.query(`SELECT stocked_quantity FROM inventory_level_location WHERE inventory_item_id=$1 AND location_id=$2`, [link.inventory_item_id, locationId])
        : await pool.query(`SELECT COALESCE(SUM(stocked_quantity),0)::int AS stocked FROM inventory_level_location WHERE inventory_item_id=$1`, [link.inventory_item_id])
      const stocked = Number(level.rows[0]?.stocked_quantity ?? level.rows[0]?.stocked ?? 0)
      minAvail = Math.min(minAvail, Math.floor(stocked / required))
    }
    return minAvail
  }

  private async reserveAtLocation(client: QueryClient, input: ReserveInput) {
    if (!input.allow_backorder) {
      const moved = await client.query(
        `UPDATE inventory_level_location
         SET stocked_quantity = stocked_quantity - $3,
             reserved_quantity = reserved_quantity + $3,
             updated_at = NOW()
         WHERE inventory_item_id=$1 AND location_id=$2 AND stocked_quantity >= $3
         RETURNING stocked_quantity`,
        [input.inventory_item_id, input.location_id, input.quantity]
      )
      if (moved.rowCount === 0) {
        const current = await client.query(
          `SELECT stocked_quantity FROM inventory_level_location WHERE inventory_item_id=$1 AND location_id=$2`,
          [input.inventory_item_id, input.location_id]
        )
        const available = Number(current.rows[0]?.stocked_quantity ?? 0)
        throw Object.assign(new Error(`Insufficient stock at location (available ${available})`), { statusCode: 400 })
      }
    }

    const { rows } = await client.query(
      `INSERT INTO reservation_item
         (inventory_item_id, location_id, line_item_id, quantity, allow_backorder, description, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [input.inventory_item_id, input.location_id, input.line_item_id ?? null, input.quantity, input.allow_backorder ?? false, input.description ?? null, input.metadata ? JSON.stringify(input.metadata) : null]
    )
    return rows[0]
  }

  async reserve(input: ReserveInput) {
    const client = await pool.connect()
    try {
      await client.query("BEGIN")
      const reservation = await this.reserveAtLocation(client, input)
      await client.query("COMMIT")
      return reservation
    } catch (error) {
      await client.query("ROLLBACK")
      throw error
    } finally {
      client.release()
    }
  }

  /** Reserve all inventory items required by one order line. Returns false for legacy/untracked variants. */
  async reserveVariant(
    client: QueryClient,
    input: { variantId: string; lineItemId: string; orderId: string; quantity: number }
  ): Promise<boolean> {
    const variant = await client.query(`SELECT manage_inventory, allow_backorder FROM product_variant WHERE id=$1 AND deleted_at IS NULL`, [input.variantId])
    if (!variant.rows[0]?.manage_inventory) return true

    const links = await client.query(
      `SELECT inventory_item_id, required_quantity FROM variant_inventory_item WHERE variant_id=$1 ORDER BY inventory_item_id`,
      [input.variantId]
    )
    if (links.rows.length === 0) return false

    const allowBackorder = Boolean(variant.rows[0].allow_backorder)
    for (const link of links.rows) {
      const requiredPerUnit = Number(link.required_quantity)
      let remaining = input.quantity * requiredPerUnit
      if (remaining <= 0) continue
      // Keep checkout aligned with product/cart availability, which currently pools
      // inventory across all locations.
      const levels = await client.query(
        `SELECT location_id, stocked_quantity
         FROM inventory_level_location
         WHERE inventory_item_id=$1
         ORDER BY stocked_quantity DESC, location_id
         FOR UPDATE`,
        [link.inventory_item_id]
      )

      const available = levels.rows.reduce((sum: number, level: any) => sum + Number(level.stocked_quantity), 0)
      if (!allowBackorder && available < remaining) {
        throw Object.assign(new Error(`Insufficient stock: only ${Math.floor(available / requiredPerUnit)} available`), { statusCode: 400 })
      }

      for (const level of levels.rows) {
        const quantity = Math.min(remaining, Number(level.stocked_quantity))
        if (quantity <= 0) continue
        await this.reserveAtLocation(client, {
          inventory_item_id: link.inventory_item_id,
          location_id: level.location_id,
          line_item_id: input.lineItemId,
          quantity,
          description: `Storefront order ${input.orderId}`,
          metadata: { source: "storefront-checkout", order_id: input.orderId, variant_id: input.variantId, required_quantity: requiredPerUnit },
        })
        remaining -= quantity
        if (remaining === 0) break
      }

      if (remaining > 0 && allowBackorder && levels.rows[0]) {
        await this.reserveAtLocation(client, {
          inventory_item_id: link.inventory_item_id,
          location_id: levels.rows[0].location_id,
          line_item_id: input.lineItemId,
          quantity: remaining,
          allow_backorder: true,
          description: `Storefront backorder ${input.orderId}`,
          metadata: { source: "storefront-checkout", order_id: input.orderId, variant_id: input.variantId, required_quantity: requiredPerUnit },
        })
      }
    }
    return true
  }

  private async consumeReservation(client: QueryClient, reservation: any, quantity: number): Promise<void> {
    if (!reservation.allow_backorder) {
      const level = await client.query(
        `UPDATE inventory_level_location
         SET reserved_quantity = reserved_quantity - $3, updated_at=NOW()
         WHERE inventory_item_id=$1 AND location_id=$2 AND reserved_quantity >= $3`,
        [reservation.inventory_item_id, reservation.location_id, quantity]
      )
      if (level.rowCount === 0) {
        throw Object.assign(new Error(`Reserved stock is inconsistent for reservation ${reservation.id}`), { statusCode: 409 })
      }
    }
    if (quantity === Number(reservation.quantity)) {
      await client.query(`UPDATE reservation_item SET deleted_at=NOW() WHERE id=$1 AND deleted_at IS NULL`, [reservation.id])
    } else {
      await client.query(`UPDATE reservation_item SET quantity=quantity-$2 WHERE id=$1 AND deleted_at IS NULL`, [reservation.id, quantity])
    }
  }

  /** Consume only the reservations represented by the items in this delivered fulfillment. */
  async fulfillForFulfillment(client: QueryClient, fulfillmentId: string): Promise<void> {
    const items = await client.query(`SELECT fi.line_item_id, fi.quantity FROM fulfillment_item fi WHERE fi.fulfillment_id=$1 ORDER BY fi.line_item_id`, [fulfillmentId])
    for (const item of items.rows) {
      const reservations = await client.query(
        `SELECT * FROM reservation_item
         WHERE line_item_id=$1 AND deleted_at IS NULL AND metadata->>'source'='storefront-checkout'
         ORDER BY inventory_item_id, created_at, id FOR UPDATE`,
        [item.line_item_id]
      )
      const byInventory = new Map<string, any[]>()
      for (const reservation of reservations.rows) {
        const group = byInventory.get(reservation.inventory_item_id) ?? []
        group.push(reservation)
        byInventory.set(reservation.inventory_item_id, group)
      }
      for (const group of byInventory.values()) {
        const requiredPerUnit = Number(group[0].metadata?.required_quantity ?? 1)
        let remaining = Number(item.quantity) * requiredPerUnit
        for (const reservation of group) {
          const quantity = Math.min(remaining, Number(reservation.quantity))
          if (quantity > 0) await this.consumeReservation(client, reservation, quantity)
          remaining -= quantity
          if (remaining === 0) break
        }
        if (remaining > 0) {
          throw Object.assign(new Error(`Missing reservation for order line ${item.line_item_id}`), { statusCode: 409 })
        }
      }
    }
  }

  async fulfillReservation(reservationId: string) {
    const client = await pool.connect()
    try {
      await client.query("BEGIN")
      const reservation = await client.query(`SELECT * FROM reservation_item WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`, [reservationId])
      if (!reservation.rows[0]) throw Object.assign(new Error("Reservation not found"), { statusCode: 404 })
      await this.consumeReservation(client, reservation.rows[0], Number(reservation.rows[0].quantity))
      await client.query("COMMIT")
    } catch (error) {
      await client.query("ROLLBACK")
      throw error
    } finally {
      client.release()
    }
  }

  /** Canceling an order returns held units to the sellable bucket. */
  async releaseForOrder(client: QueryClient, orderId: string): Promise<void> {
    const reservations = await client.query(
      `SELECT * FROM reservation_item
       WHERE deleted_at IS NULL AND metadata->>'source'='storefront-checkout' AND metadata->>'order_id'=$1
       ORDER BY id FOR UPDATE`,
      [orderId]
    )
    for (const reservation of reservations.rows) {
      if (!reservation.allow_backorder) {
        const released = await client.query(
          `UPDATE inventory_level_location
           SET stocked_quantity=stocked_quantity+$3, reserved_quantity=reserved_quantity-$3, updated_at=NOW()
           WHERE inventory_item_id=$1 AND location_id=$2 AND reserved_quantity >= $3`,
          [reservation.inventory_item_id, reservation.location_id, reservation.quantity]
        )
        if (released.rowCount === 0) {
          throw Object.assign(new Error(`Reserved stock is inconsistent for reservation ${reservation.id}`), { statusCode: 409 })
        }
      }
      await client.query(`UPDATE reservation_item SET deleted_at=NOW() WHERE id=$1`, [reservation.id])
    }
  }
}

export const locationInventoryService = new LocationInventoryService()
