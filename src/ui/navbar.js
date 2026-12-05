/**
 * Handles lightweight UI feedback for navbar links and micro-toasts.
 */
export function initNavbar() {
  const toastRegion = document.getElementById('toast-region');
  let activeTimer = null;

  function showToast(message) {
    if (!toastRegion || !message) return;
    toastRegion.innerHTML = '';
    const toast = document.createElement('div');
    toast.className = 'ui-toast';
    toast.textContent = message;
    toastRegion.appendChild(toast);

    if (activeTimer) clearTimeout(activeTimer);
    activeTimer = setTimeout(() => {
      toast.remove();
    }, 2400);
  }

  document.querySelectorAll('[data-nav-toast]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      showToast(el.getAttribute('data-nav-toast'));
    });
  });

  return { showToast };
}
