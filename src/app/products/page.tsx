import { ProductDrawer } from "@/components/product/product-drawer";
import { ProductsTable } from "@/components/product/products-table";
import { EmptyState, NotConfigured, PageHeader } from "@/components/ui/primitives";
import { PRODUCT_TYPES, type ProductType } from "@/domain/types";
import { productTypeLabel } from "@/lib/format";
import { getCompetitors, getProducts, type ProductFilters } from "@/lib/queries";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function single(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function isProductType(value: string | undefined): value is ProductType {
  return value != null && (PRODUCT_TYPES as readonly string[]).includes(value);
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;

  const filters: ProductFilters = {
    ...(single(params, "provider") ? { providers: [single(params, "provider") as string] } : {}),
    ...(isProductType(single(params, "type"))
      ? { productTypes: [single(params, "type") as ProductType] }
      : {}),
    ...(single(params, "q") ? { search: single(params, "q") } : {}),
    ...(single(params, "change")
      ? { changeFilter: single(params, "change") as ProductFilters["changeFilter"] }
      : {}),
    ...(single(params, "min") ? { minPrice: Number(single(params, "min")) } : {}),
    ...(single(params, "max") ? { maxPrice: Number(single(params, "max")) } : {}),
    ...(single(params, "nights") ? { nights: Number(single(params, "nights")) } : {}),
    ...(single(params, "ticket") ? { ticketIncluded: single(params, "ticket") === "1" } : {}),
    ...(single(params, "flight") ? { flightIncluded: single(params, "flight") === "1" } : {}),
    ...(single(params, "hotel") ? { hotelIncluded: single(params, "hotel") === "1" } : {}),
  };

  const [data, competitors] = await Promise.all([getProducts(filters), getCompetitors()]);

  if (!data.configured) {
    return (
      <>
        <PageHeader title="כל החבילות" />
        <NotConfigured />
      </>
    );
  }

  const providerOptions = competitors.configured ? competitors.competitors : [];

  return (
    <>
      <PageHeader
        title="כל החבילות"
        description="טבלה מלאה של כל המוצרים שנאספו. ניתן לבחור אילו עמודות יוצגו."
      />

      <FilterBar params={params} providers={providerOptions} />

      {data.products.length === 0 ? (
        <EmptyState
          title="לא נמצאו חבילות"
          description="לא נמצאו מוצרים התואמים לסינון שנבחר, או שטרם בוצעה סריקה."
        />
      ) : (
        <ProductsTable products={data.products} />
      )}

      <ProductDrawer />
    </>
  );
}

function FilterBar({
  params,
  providers,
}: {
  params: SearchParams;
  providers: Array<{ slug: string; name: string; nameHe: string | null }>;
}) {
  return (
    <form
      method="get"
      className="mb-4 flex flex-wrap items-end gap-2 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
    >
      <Labelled label="חיפוש">
        <input
          type="search"
          name="q"
          defaultValue={single(params, "q") ?? ""}
          placeholder="ברצלונה, ארסנל, ליגת האלופות…"
          className="w-52 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-xs"
        />
      </Labelled>

      <Labelled label="ספק">
        <select
          name="provider"
          defaultValue={single(params, "provider") ?? ""}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        >
          <option value="">הכל</option>
          {providers.map((provider) => (
            <option key={provider.slug} value={provider.slug}>
              {provider.nameHe ?? provider.name}
            </option>
          ))}
        </select>
      </Labelled>

      <Labelled label="סוג מוצר">
        <select
          name="type"
          defaultValue={single(params, "type") ?? ""}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        >
          <option value="">הכל</option>
          {PRODUCT_TYPES.map((type) => (
            <option key={type} value={type}>
              {productTypeLabel(type)}
            </option>
          ))}
        </select>
      </Labelled>

      <Labelled label="שינוי">
        <select
          name="change"
          defaultValue={single(params, "change") ?? ""}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        >
          <option value="">הכל</option>
          <option value="NEW">חדש היום</option>
          <option value="DOWN">ירד במחיר</option>
          <option value="UP">עלה במחיר</option>
          <option value="FLAT">ללא שינוי</option>
          <option value="REMOVED">נעלם</option>
        </select>
      </Labelled>

      <Labelled label="טיסה">
        <select
          name="flight"
          defaultValue={single(params, "flight") ?? ""}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        >
          <option value="">הכל</option>
          <option value="1">כלולה</option>
          <option value="0">לא כלולה</option>
        </select>
      </Labelled>

      <Labelled label="מלון">
        <select
          name="hotel"
          defaultValue={single(params, "hotel") ?? ""}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        >
          <option value="">הכל</option>
          <option value="1">כלול</option>
          <option value="0">לא כלול</option>
        </select>
      </Labelled>

      <Labelled label="מחיר מ-">
        <input
          type="number"
          name="min"
          min={0}
          defaultValue={single(params, "min") ?? ""}
          className="numeric w-20 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        />
      </Labelled>

      <Labelled label="עד">
        <input
          type="number"
          name="max"
          min={0}
          defaultValue={single(params, "max") ?? ""}
          className="numeric w-20 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        />
      </Labelled>

      <Labelled label="לילות">
        <input
          type="number"
          name="nights"
          min={0}
          defaultValue={single(params, "nights") ?? ""}
          className="numeric w-16 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        />
      </Labelled>

      <button
        type="submit"
        className="rounded-lg bg-[var(--color-brand)] px-3 py-1.5 text-xs font-semibold text-white"
      >
        סינון
      </button>
      <a
        href="/products"
        className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium"
      >
        ניקוי
      </a>
    </form>
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-medium text-[var(--color-ink-muted)]">{label}</span>
      {children}
    </label>
  );
}
