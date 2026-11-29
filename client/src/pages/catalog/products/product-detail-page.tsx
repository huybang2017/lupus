import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "@/shared/api/client";
import { parseList } from "@/shared/api/list";
import { Badge, fmtCell } from "@/widgets/ui/surfaces";
import {
  Alert,
  EmptyState,
  RowMenu,
  Spinner,
} from "@/widgets/ui/primitives";
import {
  CheckListField,
  CheckboxField,
  FormDrawer,
  FormField,
  HiddenFileInput,
  NumberField,
  SelectField,
  TextAreaField,
  TextField,
  toggleInList,
} from "@/widgets/form";
import { DataTable, TableSearch, type TableColumn } from "@/widgets/table";
import { DetailSection, JsonSection, KV, MetadataSection } from "@/widgets/detail/detail-section";
import { MetadataDrawer } from "@/widgets/detail/metadata-drawer";
import { StatusDot } from "@/widgets/cells/product-cells";
import { countryName } from "@/shared/i18n/country-options";
import {
  ProductAttributesDrawer,
  ProductChannelsPicker,
  ProductGeneralDrawer,
  ProductOrganizeDrawer,
  ProductShippingDrawer,
  ProductVariantDrawer,
  ProductVariantsEditor,
} from "@/pages/catalog/products/product-forms";
import type {
  MoneyAmount,
  Product,
  ProductImage,
  ProductOption,
  ProductVariant,
} from "@/pages/catalog/products/product-types";
import { requestConfirm, useConfirm } from "@/widgets/confirm";
import { MultiCombobox, type ExistingOption } from "@/widgets/wizard/product-options-editor";

function money(prices: MoneyAmount[]): string {
  if (!Array.isArray(prices) || prices.length === 0) return "–";
  return prices
    .map(
      (p) =>
        `${Number(p.amount)} ${String(p.currency_code ?? "").toUpperCase()}`,
    )
    .join(", ");
}

export function ProductDetailPage() {
  const confirm = useConfirm();
  const { id = "" } = useParams<{ slug: string; id: string }>();
  const navigate = useNavigate();
  const [product, setProduct] = useState<Product | null>(null);
  const [channels, setChannels] = useState<any[]>([]);
  const [totalChannels, setTotalChannels] = useState<number | null>(null);
  const [profiles, setProfiles] = useState<any[]>([]);
  const [stockByVariant, setStockByVariant] = useState<
    Record<string, { qty: number; locs: number }>
  >({});
  const [variantQuery, setVariantQuery] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<
    | null
    | "general"
    | "attributes"
    | "organize"
    | "shipping"
    | "channels"
    | "metadata"
    | "editVariants"
    | "option"
    | "variant"
    | { editVariant: ProductVariant }
  >(null);

  function load() {
    setErr(null);
    api<{ product: Product }>(`/admin/products/${id}`)
      .then((d) => setProduct(d.product))
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    api(`/admin/products/${id}/sales-channels`)
      .then((d: any) => setChannels(parseList(d).items))
      .catch(() => {});
    api("/admin/sales-channels?limit=1&offset=0")
      .then((d: any) => setTotalChannels(parseList(d, 1).count ?? null))
      .catch(() => {});
    api("/admin/shipping-profiles?limit=100&offset=0")
      .then((d: any) => setProfiles(parseList(d, 100).items))
      .catch(() => {});
  }
  useEffect(load, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = () => {
    setDrawer(null);
    load();
  };

  // Availability per variant: sum stocked quantities over linked inventory items.
  useEffect(() => {
    const variants: ProductVariant[] = product?.variants ?? [];
    const itemIds = [
      ...new Set(
        variants
          .flatMap((v) =>
            (v.inventory_items ?? []).map((l) => l.inventory_item_id),
          )
          .filter(Boolean),
      ),
    ];
    if (itemIds.length === 0) {
      setStockByVariant({});
      return;
    }
    let alive = true;
    Promise.all(
      itemIds.map((iid) =>
        api(`/admin/inventory-items/${iid}/location-levels?limit=100&offset=0`)
          .then((d: any) => ({ iid, levels: parseList(d, 100).items }))
          .catch(() => ({ iid, levels: [] })),
      ),
    ).then((rows) => {
      if (!alive) return;
      const qtyByItem: Record<string, { qty: number; locs: number }> = {};
      for (const r of rows) {
        qtyByItem[r.iid] = {
          qty: r.levels.reduce(
            (s: number, l: any) => s + Number(l.stocked_quantity ?? 0),
            0,
          ),
          locs: new Set(r.levels.map((l: any) => l.location_id)).size,
        };
      }
      const out: Record<string, { qty: number; locs: number }> = {};
      for (const v of variants) {
        let qty = 0;
        const locs = new Set<string>();
        for (const l of v.inventory_items ?? []) {
          const q = qtyByItem[l.inventory_item_id];
          if (!q) continue;
          qty += q.qty * Number(l.required_quantity ?? 1);
        }
        // locations spanned by this variant's items
        for (const l of v.inventory_items ?? []) {
          const rowsFor = rows.find((r) => r.iid === l.inventory_item_id);
          for (const lv of rowsFor?.levels ?? [])
            if (lv.location_id) locs.add(lv.location_id);
        }
        out[v.id] = { qty, locs: locs.size };
      }
      setStockByVariant(out);
    });
    return () => {
      alive = false;
    };
  }, [product]);

  async function del() {
    if (!(await confirm({ description: `Delete product ${id}?` }))) return;
    try {
      await api(`/admin/products/${id}`, { method: "DELETE" });
      navigate("/r/products");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  const profile = profiles.find(
    (p: any) =>
      p.id === (product?.shipping_profile_id ?? product?.shipping_profile?.id),
  );
  const optionTitles: string[] = (product?.options ?? []).map(
    (o) => o.title,
  );
  const variants: ProductVariant[] = (product?.variants ?? []).filter((v) => {
    const q = variantQuery.trim().toLowerCase();
    return !q || `${v.title ?? ""} ${v.sku ?? ""}`.toLowerCase().includes(q);
  });
  const variantColumns: TableColumn<ProductVariant>[] = [
    {
      key: "title",
      label: "Title",
      render: (v) => (
        <span style={{ fontWeight: 600 }}>{fmtCell(v.title)}</span>
      ),
    },
    {
      key: "sku",
      label: "SKU",
      mono: true,
      render: (v) => fmtCell(v.sku),
    },
    ...optionTitles.map((t: string) => ({
      key: `option:${t}`,
      label: t,
      render: (v: ProductVariant) =>
        v.options?.[t] ? (
          <span className="badge badge-gray">{v.options[t]}</span>
        ) : (
          "–"
        ),
    })),
    {
      key: "inventory",
      label: "Inventory",
      render: (v) => {
        const st = stockByVariant[v.id];
        return (
          <span style={{ fontSize: 12 }}>
            {st
              ? `${st.qty} available at ${st.locs} location${st.locs === 1 ? "" : "s"}`
              : "–"}
          </span>
        );
      },
    },
  ];

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: 4,
        }}
      >
        <Link
          to="/r/products"
          style={{
            color: "var(--fg-subtle)",
            textDecoration: "none",
            fontSize: 13,
          }}
        >
          Products
        </Link>
        <span style={{ color: "var(--fg-muted)", fontSize: 13 }}>›</span>
        <span style={{ fontSize: 13, fontWeight: 600 }}>
          {product?.title ?? id}
        </span>
      </div>

      {err ? <Alert>{err}</Alert> : null}
      {!product && !err ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 48 }}>
          <Spinner size={22} />
        </div>
      ) : null}

      {product ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) 300px",
            gap: 16,
            alignItems: "start",
          }}
        >
          {/* Left column */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
              minWidth: 0,
            }}
          >
            <DetailSection
              title={product.title}
              action={
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <StatusDot status={product.status} />
                  <RowMenu
                    items={[
                      { label: "Edit", onClick: () => setDrawer("general") },
                      { label: "Delete", danger: true, onClick: del },
                    ]}
                  />
                </div>
              }
            >
              <KV
                rows={[
                  ["Description", fmtCell(product.description)],
                  ["Subtitle", fmtCell(product.subtitle)],
                  [
                    "Handle",
                    <span key="h" className="mono">
                      /{fmtCell(product.handle)}
                    </span>,
                  ],
                  ["Material", fmtCell(product.material)],
                  ["Discountable", String(product.discountable !== false)],
                ]}
              />
            </DetailSection>

            <MediaSection product={product} onChanged={load} />
            <OptionsSection
              product={product}
              onChanged={load}
              onAdd={() => setDrawer("option")}
            />

            <DetailSection
              title="Variants"
              action={
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <TableSearch
                    value={variantQuery}
                    onChange={setVariantQuery}
                    placeholder="Search"
                    width={160}
                  />
                  <button
                    className="btn btn-secondary"
                    onClick={() => setDrawer("editVariants")}
                    disabled={(product.variants ?? []).length === 0}
                  >
                    Edit variants
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => setDrawer("variant")}
                  >
                    Create
                  </button>
                </div>
              }
            >
              <DataTable
                columns={variantColumns}
                rows={variants}
                rowKey={(v) => v.id}
                onRowClick={(v) => navigate(`/r/products/${product.id}/variants/${v.id}`)}
                emptyTitle="No variants"
                emptyHint="Add variants for this product"
                rowActions={(v) => [
                  {
                    label: "Edit",
                    onClick: () => setDrawer({ editVariant: v }),
                  },
                  {
                    label: "Delete",
                    danger: true,
                    onClick: () => delVariant(product.id, v.id, load, setErr),
                  },
                ]}
              />
            </DetailSection>
          </div>

          {/* Right rail */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
              minWidth: 0,
            }}
          >
            <DetailSection
              title="Sales Channels"
              action={
                <RowMenu
                  items={[
                    { label: "Edit", onClick: () => setDrawer("channels") },
                  ]}
                />
              }
            >
              {channels.length === 0 ? (
                <div style={{ fontSize: 13, color: "var(--fg-subtle)" }}>
                  Not available in any channel
                </div>
              ) : (
                <>
                  {channels.slice(0, 3).map((c: any) => (
                    <div
                      key={c.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 0",
                        fontSize: 13,
                      }}
                    >
                      <span
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 6,
                          background: "var(--hover-bg)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                        }}
                      >
                        ◈
                      </span>
                      <span style={{ fontWeight: 500 }}>{c.name}</span>
                    </div>
                  ))}
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--fg-subtle)",
                      marginTop: 6,
                    }}
                  >
                    Available in {channels.length} of {totalChannels ?? channels.length} sales
                    channels
                  </div>
                </>
              )}
            </DetailSection>

            <DetailSection
              title="Shipping configuration"
              action={
                <RowMenu
                  items={[
                    { label: "Edit", onClick: () => setDrawer("shipping") },
                  ]}
                />
              }
            >
              <div
                className="card"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "10px 12px",
                  fontSize: 13,
                }}
              >
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    background: "var(--hover-bg)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                  }}
                >
                  ▣
                </span>
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {profile
                      ? (profile.name ?? profile.type ?? "Shipping profile")
                      : "–"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--fg-subtle)" }}>
                    {profile?.type ?? ""}
                  </div>
                </div>
              </div>
            </DetailSection>

            <DetailSection
              title="Organize"
              action={
                <RowMenu
                  items={[
                    { label: "Edit", onClick: () => setDrawer("organize") },
                  ]}
                />
              }
            >
              <KV
                rows={[
                  [
                    "Tags",
                    (product.tags ?? []).length > 0
                      ? (product.tags ?? [])
                          .map((t) => t.value ?? t.name)
                          .join(", ")
                      : "–",
                  ],
                  ["Type", fmtCell(product.type?.value ?? product.type?.title)],
                  ["Collection", fmtCell(product.collection?.title)],
                  [
                    "Categories",
                    (product.categories ?? []).length > 0 ? (
                      <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {(product.categories ?? []).map((c) => (
                          <span
                            key={c.id}
                            className="badge badge-gray"
                            style={{ maxWidth: "100%", whiteSpace: "normal", overflowWrap: "anywhere" }}
                          >
                            {c.name}
                          </span>
                        ))}
                      </span>
                    ) : (
                      "–"
                    ),
                  ],
                ]}
              />
            </DetailSection>

            <DetailSection
              title="Attributes"
              action={
                <RowMenu
                  items={[
                    { label: "Edit", onClick: () => setDrawer("attributes") },
                  ]}
                />
              }
            >
              <KV
                rows={[
                  ["Height", fmtCell(product.height)],
                  ["Width", fmtCell(product.width)],
                  ["Length", fmtCell(product.length)],
                  ["Weight", fmtCell(product.weight)],
                  ["MID code", fmtCell(product.mid_code)],
                  ["HS code", fmtCell(product.hs_code)],
                  ["Country of origin", fmtCell(countryName(product.origin_country))],
                ]}
              />
            </DetailSection>

            <MetadataSection
              metadata={product.metadata}
              onEdit={() => setDrawer("metadata")}
            />
            <JsonSection data={product} />
          </div>
        </div>
      ) : null}

      {drawer === "general" ? (
        <ProductGeneralDrawer product={product!} onClose={() => setDrawer(null)} onSaved={saved} />
      ) : null}
      {drawer === "attributes" ? (
        <ProductAttributesDrawer product={product!} onClose={() => setDrawer(null)} onSaved={saved} />
      ) : null}
      {drawer === "organize" ? (
        <ProductOrganizeDrawer product={product!} onClose={() => setDrawer(null)} onSaved={saved} />
      ) : null}
      {drawer === "shipping" ? (
        <ProductShippingDrawer product={product!} onClose={() => setDrawer(null)} onSaved={saved} />
      ) : null}
      {drawer === "channels" ? (
        <ProductChannelsPicker
          product={product!}
          selected={channels.map((c: any) => c.id)}
          onClose={() => setDrawer(null)}
          onSaved={saved}
        />
      ) : null}
      {drawer === "metadata" ? (
        <MetadataDrawer
          metadata={product!.metadata}
          onClose={() => setDrawer(null)}
          onSaved={saved}
          save={async (m: Record<string, string>) => {
            await api(`/admin/products/${product!.id}`, { method: "POST", body: { metadata: m } });
          }}
        />
      ) : null}
      {drawer === "option" ? (
        <OptionForm productId={id} onClose={() => setDrawer(null)} onSaved={saved} />
      ) : null}
      {drawer === "variant" ? (
        <ProductVariantDrawer product={product!} onClose={() => setDrawer(null)} onSaved={saved} />
      ) : null}
      {drawer === "editVariants" ? (
        <ProductVariantsEditor product={product!} onClose={() => setDrawer(null)} onSaved={saved} />
      ) : null}
      {drawer !== null && typeof drawer === "object" && "editVariant" in drawer ? (
        <ProductVariantDrawer
          product={product!}
          initial={drawer.editVariant}
          onClose={() => setDrawer(null)}
          onSaved={saved}
        />
      ) : null}
    </div>
  );
}

async function delVariant(
  productId: string,
  variantId: string,
  reload: () => void,
  setErr: (e: string | null) => void,
) {
  if (!(await requestConfirm({ description: "Delete this variant?" }))) return;
  await api(`/admin/products/${productId}/variants/${variantId}`, {
    method: "DELETE",
  })
    .then(reload)
    .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
}

// ---------- Media ----------
function MediaSection({
  product,
  onChanged,
}: {
  product: Product;
  onChanged: () => void;
}) {
  const confirm = useConfirm();
  const images: ProductImage[] = product.images ?? [];
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append("files", f, f.name));
      const up = await fetch("/admin/uploads", {
        method: "POST",
        body: fd,
        headers: {
          authorization: `Bearer ${localStorage.getItem("lupus_admin_token") ?? ""}`,
        },
      });
      const uj: any = await up.json().catch(() => null);
      const urls: string[] = Array.isArray(uj?.files)
        ? uj.files.map((f: any) => f.url ?? f.path).filter(Boolean)
        : [];
      if (urls.length === 0) throw new Error("Upload returned no files");
      await api(`/admin/products/${product.id}/images`, {
        method: "POST",
        body: { urls },
      });
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(imageId: string) {
    if (!(await confirm({ description: "Delete this image?" }))) return;
    await api(`/admin/product-images/${imageId}`, { method: "DELETE" }).catch(
      (e) => setErr(e instanceof Error ? e.message : String(e)),
    );
    onChanged();
  }

  async function setThumbnail(url: string) {
    await api(`/admin/products/${product.id}`, {
      method: "POST",
      body: { thumbnail: url },
    }).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
    onChanged();
  }

  return (
    <DetailSection
      title="Media"
      action={
        <RowMenu
          items={[
            {
              label: "Upload",
              onClick: () =>
                document.getElementById("pd-media-upload")?.click(),
            },
          ]}
        />
      }
    >
      {err ? <Alert>{err}</Alert> : null}
      <HiddenFileInput
        id="pd-media-upload"
        accept="image/*"
        multiple
        onFiles={upload}
      />
      {busy ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 12 }}>
          <Spinner />
        </div>
      ) : null}
      {images.length === 0 && !busy ? (
        <EmptyState title="No media" hint="Upload images for this product" />
      ) : (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {images.map((img, i) => (
            <div
              key={img.id}
              style={{
                position: "relative",
                width: 96,
                height: 96,
                borderRadius: 10,
                overflow: "hidden",
                background: "#fff",
                border: "1px solid var(--card-border)",
              }}
            >
              <img
                src={img.url}
                alt=""
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                }}
              />
              {i === 0 ? (
                <span
                  style={{
                    position: "absolute",
                    top: 4,
                    left: 4,
                    width: 16,
                    height: 16,
                    borderRadius: "50%",
                    background: "#2563eb",
                    color: "#fff",
                    fontSize: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  i
                </span>
              ) : null}
              <button
                onClick={() => remove(img.id)}
                title="Delete image"
                style={{
                  position: "absolute",
                  top: 2,
                  right: 2,
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  border: "none",
                  background: "rgba(0,0,0,0.55)",
                  color: "#fff",
                  fontSize: 10,
                  cursor: "pointer",
                  display: "none",
                }}
                className="img-del"
              >
                ✕
              </button>
              {product.thumbnail !== img.url ? (
                <button
                  onClick={() => setThumbnail(img.url)}
                  title="Set as thumbnail"
                  style={{
                    position: "absolute",
                    bottom: 2,
                    left: 2,
                    fontSize: 10,
                    background: "rgba(0,0,0,0.55)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 4,
                    cursor: "pointer",
                    padding: "1px 6px",
                  }}
                >
                  thumb
                </button>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </DetailSection>
  );
}

// ---------- Options ----------
function OptionsSection({
  product,
  onChanged,
  onAdd,
}: {
  product: Product;
  onChanged: () => void;
  onAdd: () => void;
}) {
  const confirm = useConfirm();
  const options: ProductOption[] = product.options ?? [];
  const [err, setErr] = useState<string | null>(null);
  const [newValue, setNewValue] = useState<Record<string, string>>({});

  async function delOption(optionId: string) {
    if (!(await confirm({ description: "Delete this option and its values?" })))
      return;
    await api(`/admin/product-options/${optionId}`, { method: "DELETE" }).catch(
      (e) => setErr(e instanceof Error ? e.message : String(e)),
    );
    onChanged();
  }

  async function addValue(optionId: string) {
    const v = (newValue[optionId] ?? "").trim();
    if (!v) return;
    await api(`/admin/product-options/${optionId}/values`, {
      method: "POST",
      body: { value: v },
    })
      .then(() => {
        setNewValue((s) => ({ ...s, [optionId]: "" }));
        onChanged();
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }

  return (
    <DetailSection
      title="Options"
      action={<RowMenu items={[{ label: "Add option", onClick: onAdd }]} />}
    >
      {err ? <Alert>{err}</Alert> : null}
      {options.length === 0 ? (
        <EmptyState title="Chưa có tùy chọn" hint="Thêm Định dạng hoặc Ngôn ngữ cho sách" />
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {options.map((o) => (
            <div
              key={o.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 0",
                borderTop: "1px solid var(--card-border)",
                fontSize: 13,
              }}
            >
              <span
                style={{ width: 120, color: "var(--fg-subtle)", flexShrink: 0 }}
              >
                {o.title}
              </span>
              <span
                style={{ flex: 1, display: "flex", gap: 6, flexWrap: "wrap" }}
              >
                {(o.values ?? []).map((v) => (
                  <span key={v.id ?? v.value} className="badge badge-gray">
                    {v.value}
                  </span>
                ))}
              </span>
              <TextField
                placeholder="New value"
                value={newValue[o.id] ?? ""}
                onChange={(v) => setNewValue((s) => ({ ...s, [o.id]: v }))}
                style={{ width: 120 }}
              />
              <button
                className="btn btn-secondary"
                style={{ padding: "5px 10px" }}
                onClick={() => addValue(o.id)}
              >
                Add
              </button>
              <RowMenu
                items={[
                  {
                    label: "Delete",
                    danger: true,
                    onClick: () => delOption(o.id),
                  },
                ]}
              />
            </div>
          ))}
        </div>
      )}
    </DetailSection>
  );
}

function OptionForm({
  productId,
  onClose,
  onSaved,
}: {
  productId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [values, setValues] = useState<string[]>([]);
  const [templates, setTemplates] = useState<ExistingOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api("/admin/product-options?limit=100&offset=0&is_exclusive=false")
      .then((response) => {
        const items = parseList(response, 100).items as any[];
        setTemplates(
          items.map((option) => ({
            title: String(option.title ?? ""),
            values: (option.values ?? []).map((value: any) => String(value.value ?? "")).filter(Boolean),
          })),
        );
      })
      .catch(() => setTemplates([]));
  }, []);

  function selectTemplate(names: string[]) {
    const next = names.at(-1) ?? "";
    setTitle(next);
    const template = templates.find((option) => option.title.toLowerCase() === next.toLowerCase());
    setValues(template ? [...template.values] : []);
  }

  async function save() {
    if (!title.trim()) {
      setErr("Title is required.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await api(`/admin/products/${productId}/options`, {
        method: "POST",
        body: {
          title: title.trim(),
          values: values.map((value) => value.trim()).filter(Boolean),
        },
      });
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormDrawer
      title="Add option"
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      error={err}
      submitLabel="Save"
    >
      <FormField label="Tùy chọn" hint="Danh sách lấy từ Products → Options">
        <MultiCombobox
          values={title ? [title] : []}
          onChange={selectTemplate}
          suggestions={templates.map((option) => option.title)}
          placeholder="Chọn Định dạng hoặc Ngôn ngữ"
        />
      </FormField>
      <FormField label="Giá trị áp dụng" hint="Giữ lại đúng các phiên bản mà đầu sách này có">
        <MultiCombobox
          values={values}
          onChange={setValues}
          suggestions={templates.find((option) => option.title === title)?.values ?? []}
          placeholder="Bìa mềm, Bìa cứng, Sách điện tử"
        />
      </FormField>
    </FormDrawer>
  );
}
