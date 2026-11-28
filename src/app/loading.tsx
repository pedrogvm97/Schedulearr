export default function Loading() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[65dvh] gap-5 px-4 select-none">
      <div className="w-16 h-16 rounded-2xl bg-[#13171e] border border-[#2b3444] p-3 flex items-center justify-center">
        <img src="/icon.png" alt="Schedulearr" className="w-full h-full object-contain" />
      </div>
      <div className="w-52 h-2 rounded-full bg-[#1b212b] overflow-hidden">
        <div className="w-1/3 h-full rounded-full bg-[#14b8a6] animate-indeterminate" />
      </div>
    </div>
  );
}
