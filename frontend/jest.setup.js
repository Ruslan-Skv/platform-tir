import '@testing-library/jest-dom';

// jsdom без ResizeObserver, а Headless UI при закрытии списка (Listbox) на него опирается
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (!('ResizeObserver' in window)) {
  window.ResizeObserver = ResizeObserverStub;
}
