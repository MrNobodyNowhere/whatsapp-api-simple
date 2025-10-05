// Custom WhatsApp API Server
// Simple, working QR code generation and message handling

const express = require('express');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const axios = require('axios');

const app = express();
app.use(express.json());

// Store clients
const clients = new Map();

// Configuration
const PORT = process.env.PORT || 3000;
const WEBHOOK_URL = process.env.WEBHOOK_URL || ''; // Your n8n webhook URL

// Initialize WhatsApp client
function initializeClient(sessionId) {
  const client = new Client({
    authStrategy: new LocalAuth({ clientId: sessionId }),
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    }
  });

  let qrCodeData = '';
  let isReady = false;

  // QR Code generation
  client.on('qr', async (qr) => {
    console.log('QR Code received for session:', sessionId);
    qrCodeData = await qrcode.toDataURL(qr);
  });

  // Client ready
  client.on('ready', () => {
    console.log('Client ready for session:', sessionId);
    isReady = true;
  });

  // Receive messages
  client.on('message', async (message) => {
    console.log('Message received:', message.body);
    
    // Send to n8n webhook
    if (WEBHOOK_URL) {
      try {
        await axios.post(WEBHOOK_URL, {
          event: 'message.received',
          sessionId: sessionId,
          from: message.from,
          body: message.body,
          timestamp: message.timestamp,
          isGroup: message.from.includes('@g.us')
        });
      } catch (error) {
        console.error('Error sending to webhook:', error.message);
      }
    }
  });

  client.initialize();

  clients.set(sessionId, {
    client,
    getQR: () => qrCodeData,
    isReady: () => isReady
  });

  return client;
}

// Routes

// Home page
app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>WhatsApp API</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          max-width: 800px;
          margin: 50px auto;
          padding: 20px;
          background: #f5f5f5;
        }
        .container {
          background: white;
          padding: 30px;
          border-radius: 10px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        h1 {
          color: #25D366;
        }
        .button {
          background: #25D366;
          color: white;
          padding: 10px 20px;
          text-decoration: none;
          border-radius: 5px;
          display: inline-block;
          margin: 10px 5px;
        }
        .button:hover {
          background: #128C7E;
        }
        .endpoint {
          background: #f0f0f0;
          padding: 10px;
          margin: 10px 0;
          border-radius: 5px;
          font-family: monospace;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <h1>🚀 WhatsApp API Server</h1>
        <p>Your WhatsApp API is running successfully!</p>
        
        <h2>📱 Quick Start:</h2>
        <a href="/start-session" class="button">Start Session & Get QR Code</a>
        
        <h2>📚 Available Endpoints:</h2>
        
        <div class="endpoint">
          <strong>GET /start-session</strong><br>
          Start new WhatsApp session and get QR code
        </div>
        
        <div class="endpoint">
          <strong>GET /qr</strong><br>
          Get current QR code image
        </div>
        
        <div class="endpoint">
          <strong>GET /status</strong><br>
          Check connection status
        </div>
        
        <div class="endpoint">
          <strong>POST /send-message</strong><br>
          Body: { "to": "971501234567@c.us", "message": "Hello!" }
        </div>
        
        <h2>🔧 Configuration:</h2>
        <p>Set environment variable <strong>WEBHOOK_URL</strong> to your n8n webhook URL to receive messages automatically.</p>
      </div>
    </body>
    </html>
  `);
});

// Start session and show QR
app.get('/start-session', (req, res) => {
  const sessionId = 'default';
  
  if (!clients.has(sessionId)) {
    initializeClient(sessionId);
  }
  
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Scan QR Code</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          text-align: center;
          padding: 50px;
          background: #f5f5f5;
        }
        .container {
          background: white;
          padding: 30px;
          border-radius: 10px;
          display: inline-block;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        h1 { color: #25D366; }
        #qr-image {
          margin: 20px 0;
          max-width: 300px;
        }
        .status {
          padding: 10px;
          border-radius: 5px;
          margin: 20px 0;
        }
        .loading { background: #fff3cd; }
        .ready { background: #d4edda; }
      </style>
      <script>
        function refreshQR() {
          fetch('/qr-json')
            .then(r => r.json())
            .then(data => {
              if (data.qr) {
                document.getElementById('qr-image').src = data.qr;
                document.getElementById('status').innerHTML = '📱 Scan this QR code with WhatsApp';
                document.getElementById('status').className = 'status loading';
              } else if (data.ready) {
                document.getElementById('status').innerHTML = '✅ Connected! WhatsApp is ready.';
                document.getElementById('status').className = 'status ready';
                document.getElementById('qr-image').style.display = 'none';
                clearInterval(interval);
              } else {
                document.getElementById('status').innerHTML = '⏳ Initializing...';
              }
            });
        }
        
        // Auto refresh every 2 seconds
        const interval = setInterval(refreshQR, 2000);
        refreshQR();
      </script>
    </head>
    <body>
      <div class="container">
        <h1>📱 Connect WhatsApp</h1>
        <div id="status" class="status loading">⏳ Generating QR code...</div>
        <img id="qr-image" src="" alt="QR Code will appear here" />
        <p>Open WhatsApp on your phone → Settings → Linked Devices → Link a Device</p>
      </div>
    </body>
    </html>
  `);
});

// Get QR code as JSON
app.get('/qr-json', (req, res) => {
  const sessionId = 'default';
  const session = clients.get(sessionId);
  
  if (!session) {
    return res.json({ error: 'No session started' });
  }
  
  res.json({
    qr: session.getQR(),
    ready: session.isReady()
  });
});

// Get QR code as image
app.get('/qr', (req, res) => {
  const sessionId = 'default';
  const session = clients.get(sessionId);
  
  if (!session || !session.getQR()) {
    return res.status(404).send('QR code not available. Start session first at /start-session');
  }
  
  const qrImage = session.getQR().replace('data:image/png;base64,', '');
  const img = Buffer.from(qrImage, 'base64');
  
  res.writeHead(200, {
    'Content-Type': 'image/png',
    'Content-Length': img.length
  });
  res.end(img);
});

// Check status
app.get('/status', (req, res) => {
  const sessionId = 'default';
  const session = clients.get(sessionId);
  
  if (!session) {
    return res.json({ status: 'No session', ready: false });
  }
  
  res.json({
    status: session.isReady() ? 'Connected' : 'Waiting for QR scan',
    ready: session.isReady()
  });
});

// Send message
app.post('/send-message', async (req, res) => {
  const { to, message } = req.body;
  const sessionId = 'default';
  
  const session = clients.get(sessionId);
  
  if (!session || !session.isReady()) {
    return res.status(400).json({ error: 'WhatsApp not connected' });
  }
  
  try {
    await session.client.sendMessage(to, message);
    res.json({ success: true, message: 'Message sent' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 WhatsApp API running on port ${PORT}`);
  console.log(`📱 Access: http://localhost:${PORT}`);
});