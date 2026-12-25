import * as React from 'react';

export function TrendChart({
  data,
}: {
  data: Array<{ date: string; total: number; generated: number }>;
}) {
  const max = Math.max(1, ...data.map((item) => item.total));
  const [active, setActive] = React.useState<number | null>(null);

  const [cursor, setCursor] = React.useState(0);
  return (
    <div>
      <div
        className="activity-chart flex h-40 items-end gap-[2px] sm:gap-1"
        role="group"
        aria-label="Grafik aktivitas surat 30 hari terakhir"
      >
        {data.map((item, index) => {
          const totalHeight = (item.total / max) * 100;
          const generatedHeight = (item.generated / max) * 100;
          return (
            <button
              key={item.date}
              type="button"
              className="group relative flex min-w-0 h-full flex-1 hover:bg-brand-soft flex-col justify-end rounded-sm"
              tabIndex={cursor === index ? 0 : -1}
              onKeyDown={(event) => {
                const next = {
                  ArrowLeft: index - 1,
                  ArrowRight: index + 1,
                  Home: 0,
                  End: data.length - 1,
                }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
              }}
              onClick={() => setActive(index)}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => {
                setCursor(index);
                setActive(index);
              }}
              onBlur={() => setActive(null)}
              aria-label={`${item.date}: ${item.total} surat, ${item.generated} terbit`}
            >
              <span
                className="w-full flex items-end rounded-t-sm bg-blue-300 transition-colors group-hover:bg-brand/30"
                style={{ height: `${totalHeight}%` }}
              >
                <span
                  className="block w-full rounded-t-sm bg-gradient-to-t from-brand-dark to-blue-500"
                  style={{
                    height: `${totalHeight === 0 ? 0 : (generatedHeight / totalHeight) * 100}%`,
                  }}
                />
              </span>
              {active === index ? (
                <span
                  style={
                    index < 9
                      ? { left: 0 }
                      : index >= data.length - 9
                        ? { right: 0 }
                        : { left: '50%', transform: 'translateX(-50%)' }
                  }
                  className="pointer-events-none absolute bottom-full z-10 mb-1 w-max rounded-md border border-line bg-white px-2 py-1 text-[11px] font-semibold text-ink shadow-float"
                >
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
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-ink-muted">
        <span>{data[0]?.date ?? '-'}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-blue-300" /> Total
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
