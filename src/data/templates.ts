import type { AspectRatioId, CollageTemplate, MediaLayer } from '../types/collage';
import {
  calculateRequirements,
  createBlankProject,
  createMediaLayer,
} from '../utils/collage';

const previewPhotos = {
  palms: '1519046904884-53103b34b206',
  beach: '1507525428034-b723cf961d3e',
  surf: '1502680390469-be75c86b636f',
  sea: '1500375592092-40eb2168fd21',
  wave: '1518837695005-2083093ee35b',
  island: '1510414842594-a61c69b5ae57',
  plane: '1436491865332-7a61a109cc05',
  van: '1469854523086-cc02fe5d8800',
  canyon: '1500530855697-b586d89ba3ee',
  road: '1494783367193-149034c05e8f',
  sunset: '1500534623283-312aade485b7',
  friends: '1529156069898-49953e39b3ac',
  peaks: '1493246507139-91e8fad9978e',
  lake: '1470770841072-f978cf4d019e',
  boat: '1476514525535-07fb3b4ae5f1',
  trail: '1551632811-561732d1e306',
  pines: '1511497584788-876760111969',
  mist: '1470071459604-3b5ec3a7fe05',
  stars: '1519681393784-d120267933ba',
  skyline: '1480714378408-67cf0d13bc1b',
  city: '1485871981521-5b1fd3805eee',
  dusk: '1519501025264-65ba15a82390',
  neon: '1519608487953-e999c86e7455',
  outfit: '1539109136881-3be0616acf4b',
  denim: '1541099649105-f69ad21f3246',
  jacket: '1529139574466-a303027c1d8b',
  shades: '1511499767150-a48a237f0083',
  shoes: '1543163521-1bf539c55dd2',
  loft: '1600210492486-724fe5c67fb0',
  sofa: '1493663284031-b7e3aefcae8e',
  lamp: '1494438639946-1ebd1d20bf85',
  plant: '1485955900006-10f4d324d411',
  leaf: '1501004318641-b39e6451bec6',
  flowers: '1490750967868-88aa4486c946',
  oranges: '1547514701-42782101795e',
  coffee: '1442512595331-e89e73853f31',
  latte: '1495474472287-4d71bcdd2085',
  brunch: '1482049016688-2d3e1b311543',
  toast: '1484723091739-30a097e8f929',
  fruit: '1493770348161-369560ae357d',
  band: '1521337581100-8ca9a73a5f79',
  mic: '1516280440614-37939bbacd81',
  guitar: '1510915361894-db8b60106cb1',
  concert: '1470229722913-7c0e2dbbafd3',
  crowd: '1524368535928-5b5e00ddc76b',
};

type Photo = keyof typeof previewPhotos;
type Pane = [photo: Photo, x: number, y: number, width: number, height: number];

function row(y: number, height: number, ...photos: Photo[]): Pane[] {
  return photos.map((photo, i) => [photo, i / photos.length, y, 1 / photos.length, height]);
}

function column(x: number, width: number, ...photos: Photo[]): Pane[] {
  return photos.map((photo, i) => [photo, x, i / photos.length, width, 1 / photos.length]);
}

interface TemplateSpec {
  id: string;
  name: string;
  aspectRatio: AspectRatioId;
  description: string;
  tags: string[];
  pages: Pane[][];
}

const templateSpecs: TemplateSpec[] = [
  {
    id: 'summer-windows', name: 'Photo dump', aspectRatio: '4:5',
    description: 'Pick two vertical shots for opposite corners, then two square details.',
    tags: ['summer', 'travel', 'mosaic'],
    pages: [[
      ['palms', 0, 0, 0.5, 0.6], ['sea', 0.5, 0.4, 0.5, 0.6],
      ['surf', 0.5, 0, 0.5, 0.4], ['beach', 0, 0.6, 0.5, 0.4],
    ]],
  },
  {
    id: 'studio-notes', name: 'Fit check', aspectRatio: '1:1',
    description: 'Start with the full outfit, then add two accessory close-ups.',
    tags: ['fashion', 'outfit', 'portrait'],
    pages: [[...column(0, 0.6, 'outfit'), ...column(0.6, 0.4, 'shades', 'shoes')]],
  },
  {
    id: 'weekend-contact', name: 'Weekend recap', aspectRatio: '4:5',
    description: 'Pick a wide cover and two details, then a pair of photos for each day.',
    tags: ['travel', 'road trip', 'contact-sheet'],
    pages: [
      [...row(0, 0.6, 'van'), ...row(0.6, 0.4, 'canyon', 'road')],
      [...row(0, 0.4, 'mist'), ...row(0.4, 0.6, 'trail')],
      [...row(0, 0.6, 'friends'), ...row(0.6, 0.4, 'sunset')],
    ],
  },
  {
    id: 'city-lights', name: 'Film strip', aspectRatio: '9:16',
    description: 'Pick three wide shots in sequence. They stack from top to bottom.',
    tags: ['cinematic', 'city', 'stories', 'triptych'],
    pages: [column(0, 1, 'skyline', 'city', 'neon')],
  },
  {
    id: 'before-after', name: 'Before & after', aspectRatio: '3:2',
    description: 'Pick the before shot first. Match the framing in the after shot.',
    tags: ['comparison', 'side by side', 'transformation'],
    pages: [row(0, 1, 'skyline', 'dusk')],
  },
  {
    id: 'field-journal', name: 'Bento grid', aspectRatio: '4:5',
    description: 'Start with your favorite shot. The next five wrap around it.',
    tags: ['nature', 'travel', 'highlights'],
    pages: [[
      ['peaks', 0, 0, 2 / 3, 2 / 3],
      ['trail', 2 / 3, 0, 1 / 3, 1 / 3], ['pines', 2 / 3, 1 / 3, 1 / 3, 1 / 3],
      ...row(2 / 3, 1 / 3, 'mist', 'lake', 'stars'),
    ]],
  },
  {
    id: 'garden-study', name: 'Mood board', aspectRatio: '3:4',
    description: 'Pick a wide center shot, then four details that share its colors.',
    tags: ['interiors', 'design', 'home', 'minimal'],
    pages: [[
      ...row(0.3, 0.4, 'loft'),
      ...row(0, 0.3, 'sofa', 'leaf'),
      ...row(0.7, 0.3, 'plant', 'lamp'),
    ]],
  },
  {
    id: 'road-trip', name: 'Panorama swipe', aspectRatio: '3:4',
    description: 'Pick two wide shots to stretch across both slides, then two square details.',
    tags: ['travel', 'mountains', 'seamless', 'landscape'],
    pages: [
      [
        ['lake', 0, 0, 4 / 3, 0.5], ['trail', 2 / 3, 0.5, 4 / 3, 0.5],
        ['boat', 0, 0.5, 2 / 3, 0.5],
      ],
      [['peaks', 1 / 3, 0, 2 / 3, 0.5]],
    ],
  },
  {
    id: 'day-in-my-life', name: 'Day in my life', aspectRatio: '9:16',
    description: 'Start and end with a wide shot. Pick two portraits in between.',
    tags: ['lifestyle', 'diary', 'stories', 'vlog'],
    pages: [[
      ...row(0, 0.28, 'latte'),
      ...row(0.28, 0.44, 'outfit', 'brunch'),
      ...row(0.72, 0.28, 'dusk'),
    ]],
  },
  {
    id: 'center-stage', name: 'Center stage', aspectRatio: '3:2',
    description: 'Choose a portrait for the center, then a pair for each side.',
    tags: ['concert', 'music', 'festival', 'events'],
    pages: [[
      ...column(0.25, 0.5, 'band'),
      ...column(0, 0.25, 'mic', 'concert'),
      ...column(0.75, 0.25, 'crowd', 'guitar'),
    ]],
  },
  {
    id: 'coastal-grid', name: 'Four favorites', aspectRatio: '1:1',
    description: 'Pick four square shots. They fill left to right, top row first.',
    tags: ['summer', 'square', 'grid', '2x2'],
    pages: [[...row(0, 0.5, 'flowers', 'oranges'), ...row(0.5, 0.5, 'beach', 'palms')]],
  },
  {
    id: 'blue-hour', name: 'Double take', aspectRatio: '9:16',
    description: 'Show the scene on top, then a closer look below.',
    tags: ['stories', 'pair', 'split screen', 'sports'],
    pages: [column(0, 1, 'wave', 'surf')],
  },
  {
    id: 'summer-postcards', name: 'Travel diary', aspectRatio: '4:5',
    description: 'Pick a wide destination shot, three portraits above it, then four highlights.',
    tags: ['vacation', 'summer', 'postcards', 'trip'],
    pages: [
      [...row(0.4, 0.6, 'island'), ...row(0, 0.4, 'plane', 'palms', 'sea')],
      [...row(0, 0.5, 'beach', 'surf'), ...row(0.5, 0.5, 'fruit', 'sunset')],
    ],
  },
  {
    id: 'three-looks', name: 'Three looks', aspectRatio: '3:2',
    description: 'Pick three tall portraits. Keep each subject near the center.',
    tags: ['fashion', 'lookbook', 'outfit', 'triptych'],
    pages: [row(0, 1, 'outfit', 'denim', 'jacket')],
  },
  {
    id: 'quiet-mornings', name: 'Cafe guide', aspectRatio: '3:4',
    description: 'Show the cafe and your drink first. Follow with a dish and two details.',
    tags: ['food', 'coffee', 'brunch', 'lifestyle'],
    pages: [
      [...row(0, 0.4, 'coffee'), ...row(0.4, 0.6, 'latte')],
      [...row(0, 0.6, 'brunch'), ...row(0.6, 0.4, 'toast', 'fruit')],
    ],
  },
  {
    id: 'phone-gallery', name: 'Gallery', aspectRatio: '9:16',
    description: 'Pick nine vertical favorites in order, three per row.',
    tags: ['stories', 'phone', 'photos', 'contact-sheet', 'grid', '3x3'],
    pages: [[
      ...row(0, 1 / 3, 'road', 'peaks', 'pines'),
      ...row(1 / 3, 1 / 3, 'palms', 'van', 'sea'),
      ...row(2 / 3, 1 / 3, 'canyon', 'boat', 'sunset'),
    ]],
  },
];

export const BUILTIN_TEMPLATES: CollageTemplate[] = templateSpecs.map(
  ({ id, name, aspectRatio, description, pages, tags }) => {
    const project = createBlankProject(name, aspectRatio);
    const templateId = `template-${id}`;
    const layers: MediaLayer[] = pages.flatMap((panes, pageIndex) =>
      panes.map(([photo, x, y, width, height], paneIndex) => ({
        ...createMediaLayer('any', { x: pageIndex + x, y, width, height }),
        id: `${templateId}-page-${pageIndex + 1}-pane-${paneIndex + 1}`,
        name: `Page ${pageIndex + 1} photo ${paneIndex + 1}`,
        source: {
          uri: `https://images.unsplash.com/photo-${previewPhotos[photo]}?auto=format&fit=crop&w=800&q=80`,
          role: 'placeholder',
        },
      })),
    );

    return {
      ...project,
      id: templateId,
      documentType: 'collage-template',
      description,
      canvas: {
        ...project.canvas,
        pageCount: pages.length,
        pageOrder: pages.map((_, index) => index),
        background: { type: 'color', color: '#111111', blur: 0 },
      },
      layers: layers.map((layer, index) => ({ ...layer, zIndex: index })),
      requirements: calculateRequirements(layers),
      metadata: {
        ...project.metadata,
        author: 'Ratios',
        category: pages.length > 1 ? 'Carousel' : aspectRatio === '9:16' ? 'Story' : 'Feed',
        tags: [...tags, 'full-bleed'],
        coverLayerId: layers[0]?.id,
      },
    };
  },
);
