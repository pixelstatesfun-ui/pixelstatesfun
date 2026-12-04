/*
 * In-memory template loader shim for the standalone live preview.
 * Matches the production templateLoader API used by TemplateItem & TemplateItemEdit.
 */

const imageStore = new Map();
let storeRef = null;

export function bindPreviewTemplateStore(store) {
  storeRef = store;
}

export function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => resolve(img);
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export function makeSampleTemplateFile(kind = 'flag') {
  const c = document.createElement('canvas');
  if (kind === 'castle') {
    c.width = 40;
    c.height = 36;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 40, 36);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, 12, 32, 22);
    ctx.fillRect(2, 6, 10, 28);
    ctx.fillRect(28, 6, 10, 28);
    ctx.fillRect(15, 2, 10, 14);
    ctx.fillStyle = '#cbd5e1';
    for (let x = 2; x <= 10; x += 4) ctx.fillRect(x, 4, 2, 3);
    for (let x = 28; x <= 36; x += 4) ctx.fillRect(x, 4, 2, 3);
    for (let x = 15; x <= 23; x += 4) ctx.fillRect(x, 0, 2, 3);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(16, 22, 8, 12);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(6, 14, 3, 4);
    ctx.fillRect(31, 14, 3, 4);
    ctx.fillRect(19, 8, 2, 4);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(20, 14, 1, 5);
    ctx.fillRect(21, 14, 5, 3);
  } else {
    c.width = 48;
    c.height = 32;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, 48, 32);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(19, 16, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(21.5, 16, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(29, 14, 5, 4);
    ctx.fillRect(30, 13, 3, 6);
  }
  return new Promise((resolve) => {
    c.toBlob((blob) => {
      const filename = kind === 'castle' ? 'kale_sablonu.png' : 'anadolu_bayrak.png';
      resolve(new File([blob], filename, { type: 'image/png' }));
    }, 'image/png');
  });
}

export function getLoadedTemplateImage(imageId) {
  return imageStore.get(imageId) || null;
}

const templateLoader = {
  async getTemplate(imageId) {
    return imageStore.get(imageId) || null;
  },

  async addFile(file, title, canvasId, x, y) {
    const img = await loadImageFromFile(file);
    const imageId = `tpl-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    imageStore.set(imageId, img);
    if (storeRef) {
      storeRef.dispatch({
        type: 's/LIST_TEMPLATE',
        imageId,
        title,
        canvasId: String(canvasId),
        x: Math.round(Number(x) || 0),
        y: Math.round(Number(y) || 0),
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    }
    return null;
  },

  async updateFile(imageId, file) {
    const img = await loadImageFromFile(file);
    imageStore.set(imageId, img);
    if (storeRef) {
      storeRef.dispatch({
        type: 's/UPD_TEMPLATE_IMG',
        imageId,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    }
  },

  changeTemplate(title, props) {
    if (storeRef) {
      storeRef.dispatch({
        type: 's/CHG_TEMPLATE',
        title,
        props,
      });
    }
  },

  deleteTemplate(title) {
    if (storeRef) {
      storeRef.dispatch({
        type: 's/REM_TEMPLATE',
        title,
      });
    }
  },

  async seedDefaults() {
    if (imageStore.size > 0) return;
    const flagFile = await makeSampleTemplateFile('flag');
    await this.addFile(flagFile, 'Anadolu Bayrağı', '0', 76, -54);
  },
};

export default templateLoader;
