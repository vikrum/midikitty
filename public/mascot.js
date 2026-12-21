// Fill gaps between the permanent stars, alternating sides as velocity rises.
const angles = [148, 266, 65, 233, 111, 356, 302, 178];

export function animateMascot(mascot, velocity) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const zoom = 1 + Math.min(1, Math.max(0, (velocity - 1) / 99));
  mascot.style.setProperty('--zoom', zoom);
  mascot.classList.toggle('right');
  const compact = mascot.offsetWidth < 120;
  const extra = Math.ceil((velocity - 50) / 10);
  mascot.querySelectorAll('.burst').forEach((star, i) => {
    for (const flight of star.getAnimations()) flight.cancel();
    if (i >= extra) return;
    const angle = (angles[i] + Math.random() * 10 - 5) * Math.PI / 180;
    const reach = 1.1 + Math.random() * 0.2;
    const arc = (Math.random() - 0.5) * 0.32;
    const pose = (radius, bend, scale) => {
      const x = Math.cos(angle + bend) * radius * (compact ? 43 : 54);
      const y = Math.sin(angle + bend) * radius * (compact ? 32 : 40);
      return 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
    };
    star.animate([
      { transform: pose(0.85, 0, 0.4), opacity: 0 },
      { transform: pose(reach, arc, 1.3), opacity: 1, offset: 0.39 },
      { transform: pose(1, -arc, 0.85), opacity: 0.9, offset: 0.78 },
      { transform: pose(0.85, 0, 0.4), opacity: 0 },
    ], { duration: 350 + Math.random() * 110, easing: 'ease-out' });
  });
  for (const star of mascot.querySelectorAll('.twinkle')) {
    // Launch away from the center, bending to opposite sides on the way out and back.
    const side = star.classList.contains('one') ? -1 : 1;
    const vertical = star.classList.contains('two') ? 1 : -1;
    const reach = ((compact ? 9 : 16) + Math.random() * (compact ? 7 : 16)) / zoom;
    const rise = (4 + Math.random() * (star.classList.contains('three') ? 8 : 14)) / zoom;
    const arc = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 6);
    const spin = arc * 5;
    const pose = (distance, bend, scale) =>
      'translate(' + side * reach * distance + 'px,' + (vertical * rise * distance + bend) +
      'px) rotate(' + spin * distance + 'deg) scale(' + scale + ')';

    // Start rapid retriggers where the previous flight left off.
    const current = getComputedStyle(star).transform;
    for (const flight of star.getAnimations()) flight.cancel();
    star.animate([
      { transform: current },
      { transform: pose(0.62, arc, 1.25), offset: 0.18 },
      { transform: pose(1, 0, 1.45), offset: 0.42 },
      { transform: pose(0.55, -arc, 1.12), offset: 0.74 },
      { transform: 'none' },
    ], { duration: 340 + Math.random() * 140, easing: 'ease-in-out' });
  }
}
