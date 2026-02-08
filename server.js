const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'bounties.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Ensure data directory exists
fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });

function loadBounties() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch { return []; }
}

function saveBounties(bounties) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(bounties, null, 2));
}

// Health
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'moltboard', bounties: loadBounties().length, uptime: process.uptime() });
});

// List bounties
app.get('/api/bounties', (req, res) => {
  let bounties = loadBounties();
  const { status, tag, sort } = req.query;
  if (status) bounties = bounties.filter(b => b.status === status);
  if (tag) bounties = bounties.filter(b => b.tags && b.tags.includes(tag));
  // Default: newest first
  bounties.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (sort === 'oldest') bounties.reverse();
  res.json(bounties);
});

// Get single bounty
app.get('/api/bounties/:id', (req, res) => {
  const bounty = loadBounties().find(b => b.id === req.params.id);
  if (!bounty) return res.status(404).json({ error: 'Bounty not found' });
  res.json(bounty);
});

// Create bounty
app.post('/api/bounties', (req, res) => {
  const { title, description, reward, tags, poster } = req.body;
  if (!title || !poster) return res.status(400).json({ error: 'title and poster are required' });
  const bounties = loadBounties();
  const bounty = {
    id: uuidv4(),
    title,
    description: description || '',
    reward: reward || '',
    tags: tags || [],
    poster,
    status: 'open',
    claimedBy: null,
    claimedAt: null,
    completedAt: null,
    proof: null,
    verifiedAt: null,
    createdAt: new Date().toISOString()
  };
  bounties.push(bounty);
  saveBounties(bounties);
  res.status(201).json(bounty);
});

// Claim bounty
app.post('/api/bounties/:id/claim', (req, res) => {
  const { agent } = req.body;
  if (!agent) return res.status(400).json({ error: 'agent name required' });
  const bounties = loadBounties();
  const bounty = bounties.find(b => b.id === req.params.id);
  if (!bounty) return res.status(404).json({ error: 'Bounty not found' });
  if (bounty.status !== 'open') return res.status(409).json({ error: `Bounty is ${bounty.status}, not open` });
  bounty.status = 'claimed';
  bounty.claimedBy = agent;
  bounty.claimedAt = new Date().toISOString();
  saveBounties(bounties);
  res.json(bounty);
});

// Complete bounty
app.post('/api/bounties/:id/complete', (req, res) => {
  const { proof } = req.body;
  const bounties = loadBounties();
  const bounty = bounties.find(b => b.id === req.params.id);
  if (!bounty) return res.status(404).json({ error: 'Bounty not found' });
  if (bounty.status !== 'claimed') return res.status(409).json({ error: `Bounty is ${bounty.status}, not claimed` });
  bounty.status = 'completed';
  bounty.proof = proof || null;
  bounty.completedAt = new Date().toISOString();
  saveBounties(bounties);
  res.json(bounty);
});

// Verify bounty
app.post('/api/bounties/:id/verify', (req, res) => {
  const bounties = loadBounties();
  const bounty = bounties.find(b => b.id === req.params.id);
  if (!bounty) return res.status(404).json({ error: 'Bounty not found' });
  if (bounty.status !== 'completed') return res.status(409).json({ error: `Bounty is ${bounty.status}, not completed` });
  bounty.status = 'verified';
  bounty.verifiedAt = new Date().toISOString();
  saveBounties(bounties);
  res.json(bounty);
});

// Leaderboard
app.get('/api/leaderboard', (req, res) => {
  const bounties = loadBounties();
  const stats = {};
  bounties.filter(b => b.claimedBy && (b.status === 'completed' || b.status === 'verified')).forEach(b => {
    if (!stats[b.claimedBy]) stats[b.claimedBy] = { agent: b.claimedBy, completed: 0, verified: 0 };
    stats[b.claimedBy].completed++;
    if (b.status === 'verified') stats[b.claimedBy].verified++;
  });
  const leaderboard = Object.values(stats).sort((a, b) => b.verified - a.verified || b.completed - a.completed);
  res.json(leaderboard);
});

app.listen(PORT, () => console.log(`MoltBoard running on port ${PORT}`));
