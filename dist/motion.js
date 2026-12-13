const track=document.querySelector('.portrait-scroll');
const scene=document.querySelector('.portrait-scene');
const stage=document.querySelector('.portrait-stage');
const canvas=document.querySelector('.portrait-canvas');
const chairImage=document.querySelector('.portrait-chair');
const orbit=document.querySelector('.services-orbit');
const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
const mobileScene = window.matchMedia('(max-width: 700px)');
const dialog=document.querySelector('.service-dialog');
const descriptions={
  massage:['Массаж лица','Время замедлиться и уделить внимание себе. Технику и интенсивность массажа обсуждаем индивидуально, с учётом ваших ощущений.'],
  peeling:['Пилинг','Знакомимся с состоянием кожи и вашим запросом. Формат и этапы процедуры подбираются индивидуально после консультации.'],
  facial:['Уход за лицом','Бережное очищение и уход по потребностям кожи. Средства и последовательность этапов обсуждаем после знакомства с вами.'],
  hydration:['Увлажнение','Забота о комфорте кожи. Обсуждаем подходящий уход и средства с учётом её особенностей и ваших привычек.'],
  device:['Аппаратный уход','Выбор методики начинается с консультации, обсуждения состояния кожи, ваших пожеланий и противопоказаний.'],
  home:['Домашний уход','Разбираем ваш привычный уход и составляем понятную последовательность действий: что использовать и в каком порядке.'],
  cleanse:['Очищение кожи','Обсуждаем потребности кожи и подбираем бережное очищение как самостоятельный этап или часть комплексного ухода.']
};

document.querySelectorAll('.service-chip').forEach(button=>button.addEventListener('click',()=>{
  const [title,description]=descriptions[button.dataset.service];
  dialog.querySelector('h2').textContent=title;
  dialog.querySelector('.service-dialog-description').textContent=description;
  dialog.showModal();
}));
dialog.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>dialog.close()));
dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dialog.close();}});

const context = canvas.getContext('2d');
const poses = new Array(6);
const poseRequests = new Array(poses.length);
const lastPose = poses.length - 1;
const atlasColumns = 4;
const atlasRows = 4;
const frameWidth = 512;
const frameHeight = 576;
let atlasRequest;
let motionAtlas;
let ready = false;
let initialized = false;
let loadVersion = 0;
let raf = 0;
let lastFrame = -1;
let width = 0;
let height = 0;
let pixelRatio = 1;
let art;
let previewPose = null;
const clamp = value => Math.max(0, Math.min(1, value));

function artRect(chipRadius) {
  const alignBottom = mobileScene.matches;
  const minimumTop = height * .07;
  const chipClearance = Math.min(chipRadius * 2 + 18, height * .38);
  const headPosition = 70 / 576;
  // A common visible bottom keeps the chair fixed and trims only transparent padding.
  const visibleBottom = alignBottom ? 552 / 576 : 1;
  const bottom = alignBottom ? height - Math.min(8, height * .05) : height;
  // Fit the standing pose on narrow screens and keep space above the seated face.
  const artHeight = Math.min(
    height * (width < 700 ? .90 : .93),
    width * 1.6,
    (bottom - minimumTop) / visibleBottom,
    (bottom - chipClearance) / (visibleBottom - headPosition)
  );
  const artWidth = artHeight * 512 / 576;
  const y = alignBottom
    ? bottom - artHeight * visibleBottom
    : Math.max(minimumTop, chipClearance - artHeight * headPosition);
  return {x: (width - artWidth) / 2, y, width: artWidth, height: artHeight};
}

function resize() {
  const rect=stage.getBoundingClientRect();
  width=rect.width;height=rect.height;
  pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const chipRadius = orbit.firstElementChild.offsetWidth / 2;
  const radiusScale = mobileScene.matches ? .9 : .8;
  const radius = Math.min(width * .36, width / 2 - chipRadius - 10, height * .38) * radiusScale;
  stage.style.setProperty('--orbit-rx',`${radius}px`);
  stage.style.setProperty('--orbit-ry',`${radius}px`);
  // Only resizing the viewport changes this layer. Scrolling never transforms it.
  art = artRect(chipRadius);
  const faceGap = mobileScene.matches ? 15 : 8;
  const centerY = Math.max(radius + chipRadius + 8, art.y + 70 / 576 * art.height + radius - chipRadius - faceGap);
  stage.style.setProperty('--orbit-center-y',`${centerY}px`);
  chairImage.style.left=`${art.x+133/512*art.width}px`;
  chairImage.style.top=`${art.y+212/576*art.height}px`;
  chairImage.style.width=`${242/512*art.width}px`;
  chairImage.style.height=`${270/576*art.height}px`;
  lastFrame=-1;
  schedule();
}

function setSettled(settled) {
  if (orbit.inert === !settled) return;
  scene.classList.toggle('is-settled',settled);
  orbit.inert=!settled;
  orbit.setAttribute('aria-hidden',String(!settled));
}

function render() {
  raf = 0;
  if (!ready || !art || !width || !height) return;

  const scrolling = previewPose === null && !reduceMotion.matches && track.classList.contains('motion-enabled');
  const distance = Math.max(1, track.offsetHeight - scene.offsetHeight);
  const stickyTop = scrolling ? Number.parseFloat(getComputedStyle(scene).top) : 0;
  const progress = scrolling ? clamp((stickyTop - track.getBoundingClientRect().top) / distance) : 1;
  const finalFrame = motionAtlas ? atlasColumns * atlasRows + 1 : lastPose;
  const position = clamp(progress / .54) * finalFrame;
  const next = Math.floor(position);
  // Keep the current pose through tiny reverse movements at a scroll boundary.
  const stableFrame = lastFrame > next && lastFrame - position < .04 ? lastFrame : next;
  const frame = previewPose === null ? stableFrame : previewPose === lastPose ? finalFrame : 0;
  if (frame !== lastFrame) {
    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

    context.clearRect(0, 0, pixelWidth, pixelHeight);
    context.save();
    context.scale(pixelWidth / width, pixelHeight / height);
    if (motionAtlas && frame > 0 && frame < finalFrame) {
      const tile = frame - 1;
      const x = (tile % atlasColumns) * frameWidth;
      const y = Math.floor(tile / atlasColumns) * frameHeight;
      context.drawImage(motionAtlas, x, y, frameWidth, frameHeight, art.x, art.y, art.width, art.height);
    } else {
      const pose = frame === finalFrame ? lastPose : frame;
      context.drawImage(poses[pose], art.x, art.y, art.width, art.height);
    }
    context.restore();
    scene.dataset.motionFrame = String(frame);
    lastFrame = frame;
    scene.classList.remove('is-static');
    scene.classList.add('canvas-ready');
  }
  setSettled(previewPose === null && progress >= .62);
}

function schedule() {
  if (!raf) raf = requestAnimationFrame(render);
}

function loadPose(index) {
  if (!poseRequests[index]) {
    const image = new Image();
    image.src = `assets/girl-poses/${String(index).padStart(3, '0')}.webp`;
    poseRequests[index] = image.decode().then(() => {
      poses[index] = image;
    }).catch(error => {
      poseRequests[index] = undefined;
      throw error;
    });
  }
  return poseRequests[index];
}

function loadMotionAtlas() {
  if (!atlasRequest) {
    const image = new Image();
    image.src = 'assets/girl-poses/inbetweens.webp';
    atlasRequest = image.decode().then(() => image).catch(() => {
      atlasRequest = undefined;
      return null;
    });
  }
  return atlasRequest;
}

async function loadPoses() {
  const version = ++loadVersion;
  const reduced = reduceMotion.matches;
  try {
    if (!context) throw new Error('Canvas is unavailable');
    const firstPose = reduced || location.hash === '#care' ? lastPose : 0;
    await Promise.all([loadPose(firstPose), chairImage.decode()]);
    if (version !== loadVersion) return;

    if (!reduced) {
      // Paint the first pose while the remaining images are downloaded.
      if (!initialized) {
        previewPose = firstPose;
        ready = true;
        resize();
      }
      const [atlas] = await Promise.all([loadMotionAtlas(), loadPose(0), loadPose(lastPose)]);
      if (!atlas) await Promise.all(Array.from(poses.keys(), loadPose));
      if (version !== loadVersion) return;
      motionAtlas = atlas;
    }
    if (version !== loadVersion) return;

    previewPose = null;
    ready = true;
    track.classList.toggle('motion-enabled', !reduced);
    if (!initialized && location.hash === '#care') {
      document.getElementById('care').scrollIntoView({behavior: 'instant', block: 'start'});
    }
    initialized = true;
    resize();
  } catch {
    if (version !== loadVersion) return;
    // Show the seated portrait and keep all service buttons usable on a failed load.
    previewPose = null;
    ready = false;
    track.classList.remove('motion-enabled');
    scene.classList.remove('canvas-ready');
    scene.classList.add('is-static');
    delete scene.dataset.motionFrame;
    setSettled(true);
  }
}
loadPoses();

window.addEventListener('scroll',schedule,{passive:true});
new ResizeObserver(resize).observe(stage);
reduceMotion.addEventListener('change',loadPoses);
window.addEventListener('pageshow',schedule);
