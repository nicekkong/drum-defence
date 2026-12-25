export interface SpriteEntry {
  readonly image: HTMLImageElement;
  readonly flashCanvas: HTMLCanvasElement;
}

export interface LoadedAssets {
  background: HTMLImageElement | null;
  drumTower: SpriteEntry | null;
  enemies: Record<string, SpriteEntry | null>;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function createWhiteFlashCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width || 128;
  canvas.height = img.naturalHeight || img.height || 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#fff9eb';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

function makeSpriteEntry(img: HTMLImageElement | null): SpriteEntry | null {
  if (!img) return null;
  return {
    image: img,
    flashCanvas: createWhiteFlashCanvas(img),
  };
}

export async function loadGameAssets(): Promise<LoadedAssets> {
  const [bg, tower, goblin, orc, bat, ogre] = await Promise.all([
    loadImage('./assets/ui/battlefield-bg.webp'),
    loadImage('./assets/sprites/drum-tower.webp'),
    loadImage('./assets/sprites/goblin-runner.webp'),
    loadImage('./assets/sprites/orc-shielder.webp'),
    loadImage('./assets/sprites/shadow-bat.webp'),
    loadImage('./assets/sprites/boss-ogre.webp'),
  ]);

  const orcEntry = makeSpriteEntry(orc);

  return {
    background: bg,
    drumTower: makeSpriteEntry(tower),
    enemies: {
      goblin: makeSpriteEntry(goblin),
      orc: orcEntry,
      orc_warlord: orcEntry,
      bat: makeSpriteEntry(bat),
      boss_ogre: makeSpriteEntry(ogre),
    },
  };
}
