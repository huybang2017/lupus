import { Router } from "express"
import { AuthedRequest, requireAuth } from "../../middleware/require-auth"
import { ebookService } from "./ebook.service"

export const ebookRouter = Router()

ebookRouter.get("/store/ebooks", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const email = String(req.auth?.email ?? "")
    const orderId = typeof req.query.order_id === "string" ? req.query.order_id : undefined
    await ebookService.reconcileForEmail(email, orderId)
    res.json({ ebooks: await ebookService.listForEmail(email, orderId) })
  } catch (error) {
    next(error)
  }
})

ebookRouter.get("/store/ebooks/:entitlementId/download/:assetId", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const email = String(req.auth?.email ?? "")
    const file = await ebookService.resolveDownload(email, req.params.entitlementId, req.params.assetId)
    res.setHeader("Cache-Control", "private, no-store")
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.download(file.file_path, file.filename, { headers: { "Content-Type": file.mime_type } }, async (error) => {
      if (error) {
        if (!res.headersSent) next(error)
        return
      }
      await ebookService.recordDownload(
        file.entitlement_id,
        file.asset_id,
        req.ip,
        req.get("user-agent") ?? undefined
      ).catch(() => undefined)
    })
  } catch (error) {
    next(error)
  }
})
