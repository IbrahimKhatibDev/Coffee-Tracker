// Draws a brew as a shareable 1080 x 1080 picture: the photo on top, the recipe
// underneath. Plain canvas, no library. It is a function of the data it is
// given and knows nothing about the page.
//
//   createShareCard(card, photo) -> Promise<Blob>   (a PNG)
//
//   card:  { title, roastery, rating, stats: [{ label, value }], gear, notes, dateText }
//   photo: an image Blob, or null to draw the coffee-cup artwork instead
//
// Redrawing the photo on a canvas also drops its hidden metadata (such as the
// location it was taken at), which suits something you are about to post.

const createShareCard = (() => {
  const SIZE = 1080;
  const PHOTO_HEIGHT = 560;
  const PAD = 64;
  const COLORS = {
    espresso: "#2f1d14",
    espresso2: "#4a2c1d",
    cream: "#f6ead9",
    muted: "#c7b39c",
    caramel: "#c8894a",
    tile: "rgba(246, 234, 217, 0.08)",
    chip: "rgba(246, 234, 217, 0.13)",
    emptyStar: "rgba(246, 234, 217, 0.22)",
  };
  const DISPLAY = '"Fraunces", Georgia, "Times New Roman", serif';
  const BODY = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';

  // The webfonts may not have loaded yet; wait for them, but never block on them
  const loadFonts = () =>
    document.fonts?.load
      ? Promise.allSettled([
          document.fonts.load(`600 72px ${DISPLAY}`),
          document.fonts.load(`500 32px ${BODY}`),
          document.fonts.load(`600 24px ${BODY}`),
          document.fonts.load(`700 44px ${BODY}`),
        ])
      : Promise.resolve();

  const setFont = (ctx, weight, size, family) => {
    ctx.font = `${weight} ${size}px ${family}`;
  };

  const roundedRect = (ctx, x, y, width, height, radius) => {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  };

  // Trim with an ellipsis until the text fits (uses the current font)
  const ellipsize = (ctx, text, maxWidth) => {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    return `${out.trimEnd()}…`;
  };

  // Shrink the font until the text fits, then trim if it still does not
  const fitText = (ctx, text, maxWidth, { weight, size, minSize, family }) => {
    let current = size;
    setFont(ctx, weight, current, family);
    while (current > minSize && ctx.measureText(text).width > maxWidth) {
      current -= 2;
      setFont(ctx, weight, current, family);
    }
    return { text: ellipsize(ctx, text, maxWidth), size: current };
  };

  const starPath = (ctx, cx, cy, outer) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? outer : outer * 0.5;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = cx + radius * Math.cos(angle);
      const y = cy + radius * Math.sin(angle);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  const STAR_RADIUS = 17;
  const STAR_GAP = 8;
  const STARS_WIDTH = 5 * STAR_RADIUS * 2 + 4 * STAR_GAP;

  const drawStars = (ctx, rating, left, centerY) => {
    for (let i = 0; i < 5; i++) {
      starPath(ctx, left + STAR_RADIUS + i * (STAR_RADIUS * 2 + STAR_GAP), centerY, STAR_RADIUS);
      ctx.fillStyle = i < rating ? COLORS.caramel : COLORS.emptyStar;
      ctx.fill();
    }
  };

  // The app's coffee cup, drawn in a 64-unit box scaled to `size`
  const drawCup = (ctx, x, y, size) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 64, size / 64);

    ctx.lineCap = "round";
    ctx.strokeStyle = COLORS.caramel;
    ctx.lineWidth = 3;
    ctx.stroke(new Path2D("M25 10c-3 4 3 6 0 10M33 10c-3 4 3 6 0 10"));

    ctx.lineCap = "butt";
    ctx.strokeStyle = COLORS.cream;
    ctx.lineWidth = 4;
    ctx.stroke(new Path2D("M44 31h3a6 6 0 0 1 0 12h-4"));

    ctx.fillStyle = COLORS.cream;
    ctx.fill(new Path2D("M13 26h33v9c0 9-7 16-16.5 16S13 44 13 35z"));

    ctx.fillStyle = COLORS.caramel;
    ctx.beginPath();
    ctx.ellipse(29.5, 28.5, 13, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    roundedRect(ctx, 9, 52, 42, 4, 2);
    ctx.fill();
    ctx.restore();
  };

  const drawCover = (ctx, bitmap, x, y, width, height) => {
    const scale = Math.max(width / bitmap.width, height / bitmap.height);
    const sourceWidth = width / scale;
    const sourceHeight = height / scale;
    ctx.drawImage(
      bitmap,
      (bitmap.width - sourceWidth) / 2,
      (bitmap.height - sourceHeight) / 2,
      sourceWidth,
      sourceHeight,
      x,
      y,
      width,
      height
    );
  };

  const drawTop = (ctx, bitmap) => {
    if (bitmap) {
      drawCover(ctx, bitmap, 0, 0, SIZE, PHOTO_HEIGHT);
      return;
    }
    const gradient = ctx.createLinearGradient(0, 0, SIZE, PHOTO_HEIGHT);
    gradient.addColorStop(0, COLORS.espresso2);
    gradient.addColorStop(1, COLORS.espresso);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, SIZE, PHOTO_HEIGHT);
    // The cup's artwork is 42 x 46 units around (30, 33) of its 64-unit box
    const cupSize = 400;
    drawCup(ctx, SIZE / 2 - (30 * cupSize) / 64, PHOTO_HEIGHT / 2 - (33 * cupSize) / 64, cupSize);
  };

  const drawPanel = (ctx, card) => {
    const gradient = ctx.createLinearGradient(0, PHOTO_HEIGHT, SIZE, SIZE);
    gradient.addColorStop(0, COLORS.espresso2);
    gradient.addColorStop(1, COLORS.espresso);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, PHOTO_HEIGHT, SIZE, SIZE - PHOTO_HEIGHT);
    // A thin accent where the photo meets the panel
    ctx.fillStyle = COLORS.caramel;
    ctx.fillRect(0, PHOTO_HEIGHT, SIZE, 6);

    const maxWidth = SIZE - PAD * 2;
    const right = SIZE - PAD;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    let y = PHOTO_HEIGHT + 48;

    // Title
    const title = fitText(ctx, card.title, maxWidth, {
      weight: 600,
      size: 72,
      minSize: 44,
      family: DISPLAY,
    });
    ctx.fillStyle = COLORS.cream;
    ctx.fillText(title.text, PAD, y);
    y += Math.round(title.size * 1.12) + 6;

    // Roastery on the left, stars on the right (or on the left when there is no roastery)
    const hasStars = Number.isInteger(card.rating) && card.rating >= 1;
    if (card.roastery || hasStars) {
      if (card.roastery) {
        setFont(ctx, 500, 32, BODY);
        ctx.fillStyle = COLORS.muted;
        const room = maxWidth - (hasStars ? STARS_WIDTH + 28 : 0);
        ctx.fillText(ellipsize(ctx, card.roastery, room), PAD, y);
      }
      if (hasStars) {
        drawStars(ctx, card.rating, card.roastery ? right - STARS_WIDTH : PAD, y + 19);
      }
      y += 44;
    }
    y += 18;

    // Dose, yield, ratio and time
    const gap = 16;
    const tileWidth = (maxWidth - gap * (card.stats.length - 1)) / card.stats.length;
    card.stats.forEach((stat, index) => {
      const x = PAD + index * (tileWidth + gap);
      ctx.fillStyle = COLORS.tile;
      roundedRect(ctx, x, y, tileWidth, 120, 20);
      ctx.fill();

      setFont(ctx, 600, 21, BODY);
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(stat.label.toUpperCase(), x + 22, y + 18);

      const value = fitText(ctx, stat.value, tileWidth - 44, {
        weight: 700,
        size: 44,
        minSize: 28,
        family: BODY,
      });
      ctx.fillStyle = COLORS.cream;
      ctx.fillText(value.text, x + 22, y + 52);
    });
    y += 120 + 22;

    // Machine, grinder and grind
    if (card.gear) {
      setFont(ctx, 500, 28, BODY);
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(ellipsize(ctx, card.gear, maxWidth), PAD, y);
      y += 40;
    }

    // Tasting notes: as many as fit, then "+n"
    if (card.notes.length > 0) {
      setFont(ctx, 600, 26, BODY);
      const chipPad = 22;
      const chipGap = 12;
      const chipHeight = 50;
      const plusWidth = ctx.measureText("+99").width + chipPad * 2;
      const drawChip = (label, x) => {
        const width = ctx.measureText(label).width + chipPad * 2;
        ctx.fillStyle = COLORS.chip;
        roundedRect(ctx, x, y, width, chipHeight, chipHeight / 2);
        ctx.fill();
        ctx.fillStyle = COLORS.cream;
        ctx.fillText(label, x + chipPad, y + 11);
        return width;
      };

      let x = PAD;
      let shown = 0;
      for (const note of card.notes.slice(0, 4)) {
        const width = ctx.measureText(note).width + chipPad * 2;
        const more = shown < card.notes.length - 1;
        if (x + width + (more ? chipGap + plusWidth : 0) > right) break;
        x += drawChip(note, x) + chipGap;
        shown++;
      }
      if (shown < card.notes.length) drawChip(`+${card.notes.length - shown}`, x);
    }

    // Footer: the date, and the app's mark
    const footerTop = SIZE - 62;
    setFont(ctx, 500, 24, BODY);
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(card.dateText, PAD, footerTop + 6);

    setFont(ctx, 600, 30, DISPLAY);
    const markWidth = ctx.measureText("Espresso++").width;
    ctx.textAlign = "right";
    ctx.fillStyle = COLORS.cream;
    ctx.fillText("Espresso++", right, footerTop + 1);
    ctx.textAlign = "left";
    drawCup(ctx, right - markWidth - 52, footerTop - 6, 44);
  };

  return async (card, photo) => {
    await loadFonts();

    let bitmap = null;
    if (photo) {
      try {
        bitmap = await createImageBitmap(photo);
      } catch {
        bitmap = null; // not an image the browser can read: use the artwork
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");

    drawTop(ctx, bitmap);
    bitmap?.close?.();
    drawPanel(ctx, card);

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't create the image."))),
        "image/png"
      );
    });
  };
})();
