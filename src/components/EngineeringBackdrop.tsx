export function EngineeringBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Subtle ambient optical spotlight */}
      <div
        className="nova-hero-glow absolute -top-24 left-1/2 w-[780px] h-[420px] rounded-full blur-3xl"
        style={{
          background: 'radial-gradient(circle, var(--hero-glow) 0%, transparent 70%)',
        }}
      />

      {/* Subtle architectural coordinate grid */}
      <div
        className="absolute inset-0 opacity-90"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--grid-line) 1px, transparent 1px), linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse 80% 70% at 50% 35%, black 35%, transparent 100%)',
          WebkitMaskImage: 'radial-gradient(ellipse 80% 70% at 50% 35%, black 35%, transparent 100%)',
        }}
      />

      {/* Minimal circuit trace SVG lines */}
      <svg
        className="absolute inset-0 w-full h-full opacity-50"
        viewBox="0 0 1200 640"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        <path
          d="M0 160 H210 L250 200 H460"
          stroke="var(--accent)"
          strokeWidth="1"
          className="nova-circuit-line"
        />
        <path
          d="M1200 120 H980 L940 160 H780"
          stroke="var(--accent)"
          strokeWidth="1"
          className="nova-circuit-line"
          style={{ animationDelay: '1.8s' }}
        />
        <path
          d="M120 520 H340 L390 470 H540"
          stroke="var(--border-strong)"
          strokeWidth="1"
          className="nova-circuit-line"
          style={{ animationDelay: '3.2s' }}
        />
        <path
          d="M1080 480 H890 L850 440 H690"
          stroke="var(--border-strong)"
          strokeWidth="1"
          className="nova-circuit-line"
          style={{ animationDelay: '0.9s' }}
        />
      </svg>

      {/* Low-contrast drifting nodes */}
      <div
        className="nova-node-drift absolute top-[24%] left-[18%] w-2 h-2 rounded-full"
        style={{ backgroundColor: 'var(--node-color)' }}
      />
      <div
        className="nova-node-drift absolute top-[38%] left-[44%] w-1.5 h-1.5 rounded-full"
        style={{ backgroundColor: 'var(--node-color)', animationDelay: '2.1s' }}
      />
      <div
        className="nova-node-drift absolute top-[20%] right-[22%] w-2 h-2 rounded-full"
        style={{ backgroundColor: 'var(--node-color)', animationDelay: '4s' }}
      />
      <div
        className="nova-node-drift absolute bottom-[24%] right-[32%] w-1.5 h-1.5 rounded-full"
        style={{ backgroundColor: 'var(--node-color)', animationDelay: '1.2s' }}
      />
    </div>
  );
}
