export default function Home() {
  return (
    <main className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-4xl mx-auto">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-4">
        Phase 1 Initialized
      </div>
      <h1 className="text-4xl font-extrabold tracking-tight bg-gradient-to-r from-blue-400 via-teal-300 to-indigo-400 bg-clip-text text-transparent sm:text-5xl">
        Generative UI Engine
      </h1>
      <p className="mt-4 text-lg text-slate-400 max-w-2xl">
        Deterministic, safe AI-designed dashboards built on structured schemas and React components.
      </p>
    </main>
  );
}
