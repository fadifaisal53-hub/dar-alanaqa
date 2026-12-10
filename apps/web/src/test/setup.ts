import '@testing-library/jest-dom';
// mock WebGL
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
  value: () => null,
});