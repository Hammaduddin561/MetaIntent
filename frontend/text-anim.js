/**
 * Hero line reveals + scroll reveals. Honors prefers-reduced-motion.
 */
(function () {
  const reduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function runHero() {
    const nodes = document.querySelectorAll('.anim-line, .anim-fade-up');
    nodes.forEach((el) => {
      const delay = Number(el.getAttribute('data-anim-delay') || 0);
      if (reduced) {
        el.classList.add('is-in');
        return;
      }
      setTimeout(() => el.classList.add('is-in'), delay);
    });
  }

  function runReveal() {
    const items = document.querySelectorAll('.reveal');
    if (!items.length) return;

    if (reduced || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-in'));
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
    );

    items.forEach((el) => io.observe(el));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      runHero();
      runReveal();
    });
  } else {
    runHero();
    runReveal();
  }
})();
