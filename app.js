// --- 1. SETUP UI AND AI ---
const videoElement = document.getElementById('webcam');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');

const hands = new Hands({locateFile: (file) => {
  return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
}});

hands.setOptions({
  maxNumHands: 2,
  modelComplexity: 1,
  minDetectionConfidence: 0.5,
  minTrackingConfidence: 0.5
});

// --- VISUAL GRID FUNCTION (UPDATED FOR SAFE ZONE) ---
function drawGrid(ctx, width, height) {
  ctx.save();
  ctx.scale(-1, 1);
  ctx.translate(-width, 0);

  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)"; 
  ctx.fillStyle = "rgba(255, 255, 255, 0.4)";   
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // NEW: Define margins (15% padding on all sides)
  const padX = width * 0.15;
  const padY = height * 0.15;
  const innerWidth = width - (padX * 2);
  const innerHeight = height - (padY * 2);

  // Draw the outer boundary box of the safe zone
  ctx.strokeRect(padX, padY, innerWidth, innerHeight);

  const colWidth = innerWidth / 3;
  const gridData = [
    { notes: ["B3", "A3", "G3"], x: 0 }, 
    { notes: ["B4", "A4", "G4", "F4", "E4", "D4", "C4"], x: 1 }, 
    { notes: ["A5", "G5", "F5", "E5", "D5", "C5"], x: 2 }  
  ];

  gridData.forEach(col => {
    const startX = padX + (col.x * colWidth);
    const sliceHeight = innerHeight / col.notes.length;

    // Draw vertical column divider inside the box
    if (col.x > 0) {
        ctx.beginPath();
        ctx.moveTo(startX, padY);
        ctx.lineTo(startX, padY + innerHeight);
        ctx.stroke();
    }

    for (let i = 0; i < col.notes.length; i++) {
      const startY = padY + (i * sliceHeight);
      
      // Draw horizontal row divider
      if (i > 0) {
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          ctx.lineTo(startX + colWidth, startY);
          ctx.stroke();
      }

      ctx.fillText(col.notes[i], startX + (colWidth / 2), startY + (sliceHeight / 2));
    }
  });
  ctx.restore();
}

// --- 2. SETUP AUDIO ENGINE (HYBRID SAMPLER) ---
let audioCtx;
let audioBuffer = null;     
let activeSource = null;    
let activeGain = null;      
let isAudioReady = false;
let wasPinched = false;

function createDefaultSound(ctx) {
    const sampleRate = ctx.sampleRate;
    const duration = 1.5; 
    const buffer = ctx.createBuffer(1, sampleRate * duration, sampleRate);
    const data = buffer.getChannelData(0);
    
    for (let i = 0; i < data.length; i++) {
        const t = i / sampleRate;
        const tone = Math.sin(2 * Math.PI * 261.63 * t) + (Math.sin(2 * Math.PI * 523.25 * t) * 0.3);
        const decay = Math.exp(-t * 4); 
        data[i] = tone * decay * 0.5; 
    }
    return buffer;
}

document.getElementById('startButton').addEventListener('click', () => {
  if (isAudioReady) return; 

  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  audioBuffer = createDefaultSound(audioCtx);
  isAudioReady = true;

  const btn = document.getElementById('startButton');
  btn.innerText = "Camera & Audio Active!";
  btn.style.backgroundColor = "#4CAF50"; 

  const statusText = document.getElementById('statusText');
  statusText.innerText = "Playing Default Synth. Show your hands & pinch!";
  statusText.style.color = "#4CAF50"; 
});

document.getElementById('soundUploader').addEventListener('change', async function(event) {
  const file = event.target.files[0];
  if (!file) return;

  const statusText = document.getElementById('statusText');
  statusText.innerText = "Processing custom audio...";
  statusText.style.color = "#ff9800";

  if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }

  const reader = new FileReader();
  reader.onload = async function(e) {
      const arrayBuffer = e.target.result;
      audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
      isAudioReady = true;

      document.getElementById('startButton').innerText = "Camera & Audio Active!";
      document.getElementById('startButton').style.backgroundColor = "#4CAF50"; 

      statusText.innerText = `Custom Sound Loaded: ${file.name}`;
      statusText.style.color = "#4CAF50"; 
  };
  reader.readAsArrayBuffer(file);
});

// --- 3. THE MAIN LOGIC LOOP ---
hands.onResults((results) => {
  canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
  drawGrid(canvasCtx, canvasElement.width, canvasElement.height);

  let isPinched = false;
  let baseOffset = 0; 
  let accidentalOffset = 0; 
  let currentVolume = 0.8;  

  if (results.multiHandLandmarks && results.multiHandedness) {
    for (let i = 0; i < results.multiHandLandmarks.length; i++) {
      const landmarks = results.multiHandLandmarks[i];
      const handedness = results.multiHandedness[i].label; 

      drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, {color: '#00FF00', lineWidth: 5});
      drawLandmarks(canvasCtx, landmarks, {color: '#FF0000', lineWidth: 2});

      if (isAudioReady && audioBuffer) {
        
        // --- RIGHT HAND: Pitch & Trigger ---
        if (handedness === "Left") { 
          const thumb = landmarks[4];
          const index = landmarks[8];
          
          const distance = Math.sqrt(Math.pow(thumb.x - index.x, 2) + Math.pow(thumb.y - index.y, 2));
          if (distance < 0.08) {
            isPinched = true;
          }

          // NEW: Math to map the hand to the 15% Safe Zone!
          let normX = (index.x - 0.15) / (1.0 - 0.30);
          let normY = (index.y - 0.15) / (1.0 - 0.30);

          // Clamp values to keep you inside the box even if you drift
          normX = Math.max(0, Math.min(1, normX));
          normY = Math.max(0, Math.min(1, normY));

          let activeScale = [];
          if (normX > 0.66) { 
            activeScale = [-1, -3, -5]; 
          } else if (normX > 0.33) { 
            activeScale = [11, 9, 7, 5, 4, 2, 0]; 
          } else { 
            activeScale = [21, 19, 17, 16, 14, 12]; 
          }

          let sliceIndex = Math.floor(normY * activeScale.length);
          sliceIndex = Math.max(0, Math.min(activeScale.length - 1, sliceIndex));
          
          baseOffset = activeScale[sliceIndex];
        }

        // --- LEFT HAND: Sharp / Natural / Flat ---
        if (handedness === "Right") { 
          const index = landmarks[8];
          // Adding safe zone clamping for the left hand too!
          let normYLeft = (index.y - 0.15) / (1.0 - 0.30);
          normYLeft = Math.max(0, Math.min(1, normYLeft));

          if (normYLeft < 0.33) {
            accidentalOffset = 1;  
          } else if (normYLeft > 0.66) {
            accidentalOffset = -1; 
          } else {
            accidentalOffset = 0;  
          }
        }
      }
    }
  }

  // --- DRAW THE ACCIDENTAL STATUS ON SCREEN ---
  canvasCtx.save();
  canvasCtx.scale(-1, 1);
  canvasCtx.translate(-canvasElement.width, 0);
  canvasCtx.font = "bold 28px sans-serif";
  canvasCtx.textAlign = "center";
  
  if (accidentalOffset === 1) {
    canvasCtx.fillStyle = "#ff5252"; 
    canvasCtx.fillText("Mode: SHARP (#)", canvasElement.width / 2, 35);
  } else if (accidentalOffset === -1) {
    canvasCtx.fillStyle = "#448aff"; 
    canvasCtx.fillText("Mode: FLAT (b)", canvasElement.width / 2, 35);
  } else {
    canvasCtx.fillStyle = "#4CAF50"; 
    canvasCtx.fillText("Mode: NATURAL", canvasElement.width / 2, 35);
  }
  canvasCtx.restore();

  // --- APPLY TO SAMPLER (POLYPHONY FIX) ---
  if (isAudioReady && audioBuffer) {
    const isSustainOn = document.getElementById('sustainToggle').checked;

    if (isPinched && !wasPinched) {
      if (!isSustainOn && activeGain && activeSource) {
          activeGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.02);
          const oldSource = activeSource;
          setTimeout(() => { try { oldSource.stop(); } catch(e){} }, 50);
      }

      activeGain = audioCtx.createGain();
      activeGain.connect(audioCtx.destination);
      activeGain.gain.setValueAtTime(currentVolume, audioCtx.currentTime);

      activeSource = audioCtx.createBufferSource();
      activeSource.buffer = audioBuffer;
      const finalOffset = baseOffset + accidentalOffset;
      activeSource.playbackRate.value = Math.pow(2, finalOffset / 12);
      
      activeSource.connect(activeGain);
      activeSource.start(0);
      
    } else if (!isPinched && wasPinched) {
      if (!isSustainOn && activeGain && activeSource) {
        activeGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
        const oldSource = activeSource;
        setTimeout(() => {
            try { oldSource.stop(); } catch(e){}
        }, 100); 
      }
    }
    wasPinched = isPinched; 
  }
});

// --- 4. START THE CAMERA ---
const camera = new Camera(videoElement, {
  onFrame: async () => {
    await hands.send({image: videoElement});
  },
  width: 640,
  height: 480
});
camera.start();