import { environment } from '../../environments/environment';

const backendUrl = environment.apiUrl.replace(/\/api$/, '');

const demoPhotos = new Map<string, string>([
  ['1511690656952-34342bb7c2f2', 'salat'], ['1455619452474-d2be8b1e70cd', 'curry'],
  ['1529042410759-befb1204b468', 'hackbaellchen'], ['1604908176997-125f25cc6f3d', 'haehnchen'],
  ['1603133872878-684f208fb84b', 'bratreis'], ['1585032226651-759b368d7246', 'pesto'],
  ['1482049016688-2d3e1b311543', 'ei'], ['1518013431117-eb1465fa5752', 'pfanne'],
  ['1547592166-23ac45744acd', 'suppe'], ['1565299624946-b28f40a0ae38', 'pizza'],
  ['1528735602780-2552fd46c7af', 'toast'], ['1563379926898-05f4575a45d8', 'garnelen'],
  ['1574484284002-952d92456975', 'lachs'], ['1504674900247-0877df9cc836', 'rind'],
  ['1551183053-bf91a1d81141', 'bolognese'], ['1565557623262-b51c2513a641', 'buttercurry'],
  ['1512621776951-a57141f2eefd', 'bowl'], ['1601050690117-94f5f6fa8bd7', 'braten'],
  ['1546964124-0cce460f38ef', 'steak'], ['1567620905732-2d1ec7ab7445', 'pancakes'],
  ['1626700051175-6818013e1d4f', 'wrap'],
  ['1473093295043-cdd812d0e601', 'penne'], ['1509722747041-616f39b57569', 'sandwich'],
  ['1600891964092-4316c288032e', 'grill'], ['1546069901-ba9599a7e63c', 'tofu'],
  ['1534948216015-843149f72be3', 'paniert'], ['1533777857889-4be7c70b33f7', 'eintopf'],
  ['1528207776546-365bb710ee93', 'pfannkuchen'], ['1547592180-85f173990554', 'couscous'],
  ['1543353071-873f17a7a088', 'gemuese'], ['1621996346565-e3dbc646d9a9', 'pesto'],
  ['1603105037880-880cd4edfb0d', 'fladenbrot'], ['1571997478779-2adcbbe9ab2f', 'nudeln'],
]);

const variants = new Map<string, string>([
  ['Lasagne', 'lasagne'], ['Hähnchenkeulen mit Kartoffeln', 'brathuhn'],
  ['Tomatensuppe mit Pizza-Brötchen', 'tomatensuppe'], ['Wikinger-Eintopf', 'eintopf'],
  ['Käse-Lauch-Suppe', 'cremesuppe'], ['Schnelle Kartoffelsuppe', 'cremesuppe'],
  ['Garnelen-Erdnuss-Curry (One-Pot)', 'rahmcurry'], ['Gemüse-Hähnchen-Curry', 'buttercurry'],
  ['Cremige Schinken-Nudeln', 'nudeln'], ['Tagliatelle mit Flusskrebsen', 'garnelen'],
  ['Pizza-Toast', 'ofenpizza'], ['Bratreis', 'pfanne'], ['Fleischbällchen-Suppe', 'eintopf'],
  ['Tofucurry mit Frühlingsgemüse', 'curry'], ['Chili sin Carne', 'suppe'],
  ['Tomaten-Basilikum-Spaghetti', 'pesto'], ['Schwarze-Bohnen-Wraps', 'salat'],
]);

export function toAbsoluteImageUrl(path: string, name?: string): string {
  const seed = /^https:\/\/images\.unsplash\.com\/photo-([\da-f-]+)\?auto=format&fit=crop&w=900&q=80$/.exec(path);
  const photo = seed && demoPhotos.get(seed[1]);
  if (photo) return `assets/recipes/${variants.get(name ?? '') ?? photo}.webp`;
  return path.startsWith('http') || path.startsWith('blob:') || path.startsWith('data:') ? path : `${backendUrl}${path}`;
}
