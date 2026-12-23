export default function Loading() {
  return (
    <div className="min-h-screen bg-oat-100" aria-busy="true" aria-label="Loading">
      <div className="border-b border-line-200 bg-white">
        <div className="enes-container flex h-[72px] items-center gap-6">
          <div className="enes-skeleton h-9 w-36" />
          <div className="enes-skeleton hidden h-11 max-w-[480px] flex-1 !rounded-full md:block" />
          <div className="enes-skeleton ml-auto h-10 w-28 !rounded-full" />
        </div>
      </div>
      <div className="bg-charcoal-950 py-16 sm:py-24">
        <div className="enes-container space-y-4">
          <div className="enes-skeleton h-4 w-40 !bg-white/10" />
          <div className="enes-skeleton h-14 w-full max-w-xl !bg-white/10" />
          <div className="enes-skeleton h-14 w-3/4 max-w-md !bg-white/10" />
        </div>
      </div>
      <div className="enes-container grid grid-cols-1 gap-5 py-10 min-[560px]:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="overflow-hidden rounded-[18px] border border-line-200 bg-white">
            <div className="enes-skeleton aspect-[4/3] !rounded-none" />
            <div className="space-y-3 p-4">
              <div className="enes-skeleton h-6 w-2/5" />
              <div className="enes-skeleton h-4 w-4/5" />
              <div className="enes-skeleton h-4 w-3/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
