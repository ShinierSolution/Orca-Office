'use strict';

globalThis.officeHatSchema = Object.freeze({
  validate(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.getPrototypeOf(value) !== Object.prototype ||
        Object.keys(value).length !== 3 ||
        !['version', 'shape', 'pixels'].every((key) => Object.hasOwn(value, key)) ||
        value.version !== 1 || value.shape !== 'overlay' || !Array.isArray(value.pixels) ||
        value.pixels.length !== 16 || Array.from(value.pixels).some((row) => typeof row !== 'string' || !/^[.kwypvgb]{16}$/.test(row))) {
      throw new Error('Use somente version: 1, shape: "overlay" e 16 linhas de 16 pixels (. k w y p v g b).');
    }
    return { version: 1, shape: 'overlay', pixels: [...value.pixels] };
  },
});
