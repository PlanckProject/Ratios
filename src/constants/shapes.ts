import type { ShapeLayer } from '../types/collage';

export type BuiltInShape = Exclude<ShapeLayer['shape'], 'svg'>;

interface ShapeDefinition {
  label: string;
  category: 'basic' | 'frames' | 'elegant' | 'floral' | 'lines';
  path: string;
  viewBox?: string;
  aspectRatio?: number;
  outline?: boolean;
}

export const SHAPE_CATEGORIES = [
  { id: 'basic', label: 'Basic shapes' },
  { id: 'frames', label: 'Photo frames' },
  { id: 'elegant', label: 'Elegant shapes' },
  { id: 'floral', label: 'Flowers & botanicals' },
  { id: 'lines', label: 'Designer lines' },
] as const;

export const SHAPES: Record<BuiltInShape, ShapeDefinition> = {
  rectangle: { label: 'Rectangle', category: 'basic', aspectRatio: 4 / 3, path: 'M4 4H96V96H4Z' },
  square: { label: 'Square', category: 'basic', path: 'M4 4H96V96H4Z' },
  rounded: { label: 'Rounded', category: 'basic', aspectRatio: 4 / 3, path: 'M20 4H80Q96 4 96 20V80Q96 96 80 96H20Q4 96 4 80V20Q4 4 20 4Z' },
  circle: { label: 'Circle', category: 'basic', path: 'M50 4A46 46 0 1 1 50 96A46 46 0 1 1 50 4Z' },
  line: { label: 'Line', category: 'lines', outline: true, aspectRatio: 8, path: 'M0 50H100' },
  triangle: { label: 'Triangle', category: 'basic', path: 'M50 4L97 95H3Z' },
  diamond: { label: 'Diamond', category: 'basic', path: 'M50 3L97 50L50 97L3 50Z' },
  hexagon: { label: 'Hexagon', category: 'basic', path: 'M26 7H74L98 50L74 93H26L2 50Z' },
  star: { label: 'Star', category: 'basic', path: 'M50 3L62 35L97 37L70 59L80 94L50 74L20 94L30 59L3 37L38 35Z' },
  'instant-frame': {
    label: 'Instant print', category: 'frames', viewBox: '0 0 100 120', aspectRatio: 5 / 6,
    path: 'M2 0H98Q100 0 100 2V118Q100 120 98 120H2Q0 120 0 118V2Q0 0 2 0Z M7 7H93V93H7Z',
  },
  'photo-strip': {
    label: 'Photo booth', category: 'frames', viewBox: '0 0 64 160', aspectRatio: 2 / 5,
    path: 'M0 0H64V160H0Z M5 5H59V49H5Z M5 54H59V98H5Z M5 103H59V147H5Z M32 157Q24 150 29 150Q31 150 32 152Q33 150 35 150Q40 150 32 157Z',
  },
  'film-frame': {
    label: 'Film negative', category: 'frames', viewBox: '0 0 150 100', aspectRatio: 3 / 2,
    path: 'M0 0H150V100H0Z M6 14H144V86H6Z ' + Array.from({ length: 10 }, (_, i) =>
      `M${4 + i * 15} 4h7v6h-7Z M${4 + i * 15} 90h7v6h-7Z`,
    ).join(' '),
  },
  'stamp-frame': {
    label: 'Postage stamp', category: 'frames',
    path: 'M0 0' + 'h2q3 6 6 0h2'.repeat(10) + 'v2q-6 3 0 6v2'.repeat(10) +
      'h-2q-3 -6 -6 0h-2'.repeat(10) + 'v-2q6 -3 0 -6v-2'.repeat(10) + 'Z M10 10H90V90H10Z',
  },
  'heart-frame': {
    label: 'Heart window', category: 'frames',
    path: 'M8 0H92Q100 0 100 8V92Q100 100 92 100H8Q0 100 0 92V8Q0 0 8 0Z M50 90C42 82 8 58 8 32C8 6 36 2 50 23C64 2 92 6 92 32C92 58 58 82 50 90Z',
  },
  'wavy-frame': {
    label: 'Ripple', category: 'frames',
    path: 'M5 5Q20 -4 35 5T65 5T95 5Q104 20 95 35T95 65T95 95Q80 104 65 95T35 95T5 95Q-4 80 5 65T5 35T5 5Z M13 13H87V87H13Z',
  },
  heart: { label: 'Heart', category: 'elegant', path: 'M50 92C35 78 4 55 4 30C4 3 36 0 50 24C64 0 96 3 96 30C96 55 65 78 50 92Z' },
  arch: { label: 'Arch', category: 'elegant', path: 'M8 96V48C8 -10 92 -10 92 48V96Z' },
  petal: { label: 'Petal', category: 'elegant', path: 'M7 92C-4 26 24 -6 91 8C105 75 74 104 7 92Z' },
  blob: { label: 'Organic', category: 'elegant', path: 'M52 5C77 -1 102 17 95 43C91 61 99 82 75 92C49 105 13 96 7 72C-4 45 11 31 22 18C30 9 42 9 52 5Z' },
  wave: { label: 'Wave', category: 'elegant', aspectRatio: 2, path: 'M3 35C24 4 32 63 53 34C76 4 78 51 97 19V91C77 118 71 69 50 93C27 117 22 70 3 96Z' },
  sparkle: { label: 'Sparkle', category: 'elegant', path: 'M50 2Q56 44 98 50Q56 56 50 98Q44 56 2 50Q44 44 50 2Z' },
  flower: {
    label: 'Blossom', category: 'floral', outline: true, viewBox: '0 0 24 24',
    path: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M12 2a3 3 0 0 1 3 3c0 .562 -.259 1.442 -.776 2.64l-.724 1.36l1.76 -1.893c.499 -.6 .922 -1 1.27 -1.205a2.968 2.968 0 0 1 4.07 1.099a3.011 3.011 0 0 1 -1.09 4.098c-.374 .217 -.99 .396 -1.846 .535l-2.664 .366l2.4 .326c1 .145 1.698 .337 2.11 .576a3.011 3.011 0 0 1 1.09 4.098a2.968 2.968 0 0 1 -4.07 1.098c-.348 -.202 -.771 -.604 -1.27 -1.205l-1.76 -1.893l.724 1.36c.516 1.199 .776 2.079 .776 2.64a3 3 0 0 1 -6 0c0 -.562 .259 -1.442 .776 -2.64l.724 -1.36l-1.76 1.893c-.499 .601 -.922 1 -1.27 1.205a2.968 2.968 0 0 1 -4.07 -1.098a3.011 3.011 0 0 1 1.09 -4.098c.374 -.218 .99 -.396 1.846 -.536l2.664 -.366l-2.4 -.325c-1 -.145 -1.698 -.337 -2.11 -.576a3.011 3.011 0 0 1 -1.09 -4.099a2.968 2.968 0 0 1 4.07 -1.099c.348 .203 .771 .604 1.27 1.205l1.76 1.894c-1 -2.292 -1.5 -3.625 -1.5 -4a3 3 0 0 1 3 -3',
  },
  daisy: {
    label: 'Daisy', category: 'floral',
    path: 'M42 34C16 1 48 -12 50 29C52 -12 84 1 58 34C99 9 111 40 71 45C112 49 99 81 65 58C89 97 58 112 54 72C50 113 19 99 42 65C3 89 -11 58 29 54C-12 50 1 19 34 42C12 8 39 -5 42 34Z',
  },
  lotus: {
    label: 'Lotus', category: 'floral', outline: true, viewBox: '0 0 24 24',
    path: 'M2 9a10 10 0 1 0 20 0 M12 19a10 10 0 0 1 10 -10 M2 9a10 10 0 0 1 10 10 M12 4a9.7 9.7 0 0 1 2.99 7.5 M9.01 11.5a9.7 9.7 0 0 1 2.99 -7.5',
  },
  leaf: {
    label: 'Botanical leaf', category: 'floral', outline: true, viewBox: '0 0 24 24',
    path: 'M5 21c.5 -4.5 2.5 -8 7 -10 M9 18c6.218 0 10.5 -3.288 11 -12v-2h-4.014c-9 0 -11.986 4 -12 9c0 1 0 3 2 5h3l.014 0',
  },
  clover: {
    label: 'Clover', category: 'floral', outline: true, viewBox: '0 0 24 24',
    path: 'M12 10l-3.397 -3.44a2.104 2.104 0 0 1 0 -2.95a2.04 2.04 0 0 1 2.912 0l.485 .39l.485 -.39a2.04 2.04 0 0 1 2.912 0a2.104 2.104 0 0 1 0 2.95l-3.397 3.44 M12 14l-3.397 3.44a2.104 2.104 0 0 0 0 2.95a2.04 2.04 0 0 0 2.912 0l.485 -.39l.485 .39a2.04 2.04 0 0 0 2.912 0a2.104 2.104 0 0 0 0 -2.95l-3.397 -3.44 M14 12l3.44 -3.397a2.104 2.104 0 0 1 2.95 0a2.04 2.04 0 0 1 0 2.912l-.39 .485l.39 .485a2.04 2.04 0 0 1 0 2.912a2.104 2.104 0 0 1 -2.95 0l-3.44 -3.397 M10 12l-3.44 -3.397a2.104 2.104 0 0 0 -2.95 0a2.04 2.04 0 0 0 0 2.912l.39 .485l-.39 .485a2.04 2.04 0 0 0 0 2.912a2.104 2.104 0 0 0 2.95 0l3.44 -3.397',
  },
  laurel: {
    label: 'Laurel wreath', category: 'floral', outline: true, viewBox: '0 0 24 24',
    path: 'M6.436 8a8.6 8.6 0 0 0 -.436 2.727c0 4.017 2.686 7.273 6 7.273s6 -3.256 6 -7.273a8.6 8.6 0 0 0 -.436 -2.727 M14.5 21s-.682 -3 -2.5 -3s-2.5 3 -2.5 3 M18.52 5.23c.292 1.666 -1.02 2.77 -1.02 2.77s-1.603 -.563 -1.895 -2.23c-.292 -1.666 1.02 -2.77 1.02 -2.77s1.603 .563 1.895 2.23 M21.094 12.14c-1.281 1.266 -3.016 .76 -3.016 .76s-.454 -1.772 .828 -3.04c1.28 -1.266 3.016 -.76 3.016 -.76s.454 1.772 -.828 3.04 M17.734 18.826c-1.5 -.575 -1.734 -2.19 -1.734 -2.19s1.267 -1.038 2.767 -.462c1.5 .575 1.733 2.19 1.733 2.19s-1.267 1.038 -2.767 .462 M6.267 18.826c1.5 -.575 1.733 -2.19 1.733 -2.19s-1.267 -1.038 -2.767 -.462c-1.5 .575 -1.733 2.19 -1.733 2.19s1.267 1.038 2.767 .462 M2.906 12.14c1.281 1.266 3.016 .76 3.016 .76s.454 1.772 -.828 -3.04c-1.281 -1.265 -3.016 -.76 -3.016 -.76s-.454 1.772 .828 3.04 M5.48 5.23c-.292 1.666 1.02 2.77 1.02 2.77s1.603 -.563 1.895 -2.23c.292 -1.666 -1.02 -2.77 -1.02 -2.77s-1.603 .563 -1.895 2.23',
  },
  flourish: {
    label: 'Flourish', category: 'lines', outline: true, aspectRatio: 4,
    path: 'M3 60C15 15 31 15 38 47C43 74 57 74 62 47C69 15 85 15 97 60 M10 57C22 31 32 38 27 54C22 68 12 56 19 51 M90 57C78 31 68 38 73 54C78 68 88 56 81 51 M38 47Q50 22 62 47',
  },
  vine: {
    label: 'Leafy divider', category: 'lines', outline: true, aspectRatio: 4,
    path: 'M4 65Q50 35 96 65 M18 57Q6 18 35 43Q30 54 18 57 M34 50Q27 14 50 38Q44 48 34 50 M51 49Q54 13 69 42Q61 50 51 49 M69 53Q79 21 87 50Q78 57 69 53 M31 51Q39 80 55 59Q46 50 31 51 M62 51Q65 80 84 64Q77 52 62 51',
  },
  'wave-line': {
    label: 'Silk wave', category: 'lines', outline: true, aspectRatio: 5,
    path: 'M2 54C14 10 24 10 36 54S58 98 70 54S88 10 98 54 M2 69C14 25 24 25 36 69S58 113 70 69S88 25 98 69',
  },
  'diamond-divider': {
    label: 'Diamond divider', category: 'lines', outline: true, aspectRatio: 6,
    path: 'M2 50H37 M63 50H98 M50 18L60 50L50 82L40 50Z M20 35L25 50L20 65L15 50Z M80 35L85 50L80 65L75 50Z',
  },
  arrow: {
    label: 'Fine arrow', category: 'lines', outline: true, aspectRatio: 5,
    path: 'M4 50H95 M78 20L96 50L78 80 M14 29L28 50L14 71 M4 29L18 50L4 71',
  },
};

export const SHAPE_IDS = Object.keys(SHAPES) as BuiltInShape[];

export function defaultShapeFill(shape: ShapeLayer['shape']): string {
  return shape !== 'svg' && SHAPES[shape].category === 'frames' ? '#FFFFFF' : '#DDFC72';
}

export const SHAPE_ARTWORK_LICENSE = `Tabler Icons
https://github.com/tabler/tabler-icons

Blossom, Lotus, Botanical leaf, Clover, and Laurel wreath are adapted from the
flower, plant-2, leaf, clover, and laurel-wreath outline icons. Their subpaths
are combined and their colors and line weights are editable in Ratios.

MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
