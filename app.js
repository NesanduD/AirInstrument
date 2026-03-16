// 1. Grab the HTML elements we created
const videoElement = document.getElementById('webcam');
const canvasElement = document.getElementById('output_canvas');
const canvasCtx = canvasElement.getContext('2d');

// 2. Set up the MediaPipe Hands AI
const hands = new Hands({locateFile: (file) => {
  return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
}});

hands.setOptions({
  maxNumHands: 2,             // We want to track both hands
  modelComplexity: 1,         // Balance between speed and accuracy
  minDetectionConfidence: 0.5,
  minTrackingConfidence: 0.5
});

// 3. What to do every time the AI sees a frame of video
hands.onResults((results) => {
  // Clear the previous drawing
  canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

  // If the AI finds hands, draw them!
  if (results.multiHandLandmarks) {
    for (const landmarks of results.multiHandLandmarks) {
      // Draw the lines connecting the joints
      drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, {color: '#00FF00', lineWidth: 5});
      // Draw the dots on the joints
      drawLandmarks(canvasCtx, landmarks, {color: '#FF0000', lineWidth: 2});
    }
  }
});

// 4. Turn on the webcam and feed it to the AI
const camera = new Camera(videoElement, {
  onFrame: async () => {
    await hands.send({image: videoElement});
  },
  width: 640,
  height: 480
});

// Start the camera!
camera.start();