import * as React from 'react';

export function TrendChart({ data }: { data: Array<{ date: string; total: number; generated: number }> }) {
  const max = Math.max(1, ...data.map((item) => item.total));
  const [active, setActive] = React.useState<number | null>(null);

  return (
    <div>
      <div className="flex h-40 items-end gap-[3px]" role="img" aria-label="Grafik aktivitas surat 30 hari terakhir">
        {data.map((item, index) => {
          const totalHeight = Math.max(2, Math.round((item.total / max) * 100));
          const generatedHeight = Math.max(0, Math.round((item.generated / max) * 100));
          return (
            <button
              key={item.date}
              type="button"
              className="group relative flex h-full flex-1 flex-col justify-end rounded-sm focus:outline-none"
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
              aria-label={`${item.date}: ${item.total} surat, ${item.generated} terbit`}
            >
              <span
                className="w-full rounded-t-sm bg-brand/20 transition-colors group-hover:bg-brand/30"
                style={{ height: `${totalHeight}%` }}
              >
                <span
                  className="block w-full rounded-t-sm bg-brand"
                  style={{ height: `${totalHeight === 0 ? 0 : (generatedHeight / totalHeight) * 100}%` }}
                />
              </span>
              {active === index ? (
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 w-max -translate-x-1/2 rounded-md border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink shadow-float">
                  {item.date}
                  <span className="block text-[10.5px] font-normal text-ink-muted">
                    {item.total} dibuat · {item.generated} terbit
                  </span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-ink-muted">
        <span>{data[0]?.date ?? '-'}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-brand/25" /> Total
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-brand" /> Terbit
          </span>
        </span>
        <span>{data[data.length - 1]?.date ?? '-'}</span>
      </div>
    </div>
  );
}
