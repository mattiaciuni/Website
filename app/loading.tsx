export default function Loading() {
  return (
    <div className="container-page py-16">
      <div className="skeleton h-4 w-24 rounded" />
      <div className="skeleton mt-4 h-9 w-2/3 max-w-md rounded-lg" />
      <div className="skeleton mt-3 h-4 w-full max-w-xl rounded" />
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="skeleton h-56 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
