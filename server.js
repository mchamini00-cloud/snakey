// SNAKEY MULTIPLAYER SERVER - OPTIMIZED FOR FREE HOSTING
// Run with: node server.js

const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

const PORT = process.env.PORT || 3000;
const WORLD = 5000;
const TICK_RATE = 12; // Reduced from 30 to 12 for free hosting

// Game state
let players = {};
let food = [];
let obstacles = [];
let biomes = [];

// Initialize world
function initWorld(){
    // Create biomes
    biomes = [
        {x:0, y:0, w:2000, h:2000, color:"rgba(20,80,20,0.3)", name:"Forest"},
        {x:2000, y:0, w:3000, h:2000, color:"rgba(200,180,100,0.2)", name:"Desert"},
        {x:0, y:2000, w:2000, h:3000, color:"rgba(20,50,150,0.3)", name:"Ocean"},
        {x:2000, y:2000, w:3000, h:3000, color:"rgba(150,30,30,0.3)", name:"Volcano"}
    ];
    
    // Create obstacles (reduced)
    obstacles = [];
    for(let i=0; i<35; i++){ // Reduced from 50
        obstacles.push({
            x: Math.random()*WORLD,
            y: Math.random()*WORLD,
            w: 50 + Math.random()*100,
            h: 50 + Math.random()*100,
            color: "#333"
        });
    }
    
    // World borders
    obstacles.push({x:-50, y:-50, w:50, h:WORLD+100, color:"#222"});
    obstacles.push({x:WORLD, y:-50, w:50, h:WORLD+100, color:"#222"});
    obstacles.push({x:-50, y:-50, w:WORLD+100, h:50, color:"#222"});
    obstacles.push({x:-50, y:WORLD, w:WORLD+100, h:50, color:"#222"});
    
    // Spawn initial food (reduced)
    spawnFood(180); // Reduced from 400
}

function spawnFood(n, x=null, y=null){
    const types = ["apple", "banana", "orange"];
    for(let i=0; i<n; i++){
        food.push({
            x: x ?? Math.random()*WORLD,
            y: y ?? Math.random()*WORLD,
            type: types[Math.floor(Math.random()*3)],
            id: Date.now() + Math.random()
        });
    }
}

function checkObstacleCollision(x, y, radius=10){
    for(let obs of obstacles){
        if(x+radius > obs.x && x-radius < obs.x+obs.w &&
           y+radius > obs.y && y-radius < obs.y+obs.h){
            return true;
        }
    }
    return false;
}

// Socket.io connections
io.on('connection', (socket) => {
    console.log('Player connected:', socket.id);
    
    socket.on('join', (data) => {
        // Create new player
        let spawnX, spawnY;
        do {
            spawnX = Math.random() * WORLD;
            spawnY = Math.random() * WORLD;
        } while(checkObstacleCollision(spawnX, spawnY));
        
        players[socket.id] = {
            id: socket.id,
            username: data.username || "Player",
            color: data.color || "#00ff88",
            x: spawnX,
            y: spawnY,
            body: [{x: spawnX, y: spawnY}],
            length: 25,
            speed: 2,
            baseSpeed: 2,
            direction: {x: 1, y: 0},
            stamina: 100,
            maxStamina: 100,
            xp: 0,
            level: 1,
            kills: 0,
            dead: false,
            boosting: false
        };
        
        // Send initial state to player
        socket.emit('init', {
            id: socket.id,
            players: players,
            food: food,
            obstacles: obstacles,
            biomes: biomes
        });
        
        // Broadcast player count
        io.emit('playerCount', Object.keys(players).length);
        
        console.log(`${data.username} joined! Total players: ${Object.keys(players).length}`);
    });
    
    socket.on('direction', (dir) => {
        if(players[socket.id]){
            players[socket.id].direction = dir;
        }
    });
    
    socket.on('boost', (boosting) => {
        if(players[socket.id]){
            players[socket.id].boosting = boosting;
        }
    });
    
    socket.on('respawn', (data) => {
        if(players[socket.id]){
            let spawnX, spawnY;
            do {
                spawnX = Math.random() * WORLD;
                spawnY = Math.random() * WORLD;
            } while(checkObstacleCollision(spawnX, spawnY));
            
            players[socket.id] = {
                id: socket.id,
                username: data.username || "Player",
                color: data.color || "#00ff88",
                x: spawnX,
                y: spawnY,
                body: [{x: spawnX, y: spawnY}],
                length: 25,
                speed: 2,
                baseSpeed: 2,
                direction: {x: 1, y: 0},
                stamina: 100,
                maxStamina: 100,
                xp: 0,
                level: 1,
                kills: 0,
                dead: false,
                boosting: false
            };
        }
    });
    
    socket.on('disconnect', () => {
        console.log('Player disconnected:', socket.id);
        delete players[socket.id];
        io.emit('playerCount', Object.keys(players).length);
    });
});

// Game loop
function gameLoop(){
    Object.values(players).forEach(player => {
        if(player.dead) return;
        
        // Handle stamina and boost
        if(player.boosting && player.stamina > 0){
            player.speed = 3.5; // Slightly reduced boost speed
            player.stamina -= 0.5;
        } else {
            player.speed = player.baseSpeed;
            player.stamina += 0.3;
        }
        player.stamina = Math.max(0, Math.min(player.maxStamina, player.stamina));
        
        // Move player
        let newX = player.x + player.direction.x * player.speed;
        let newY = player.y + player.direction.y * player.speed;
        
        // Check obstacle collision
        if(!checkObstacleCollision(newX, newY)){
            player.x = newX;
            player.y = newY;
        } else {
            // Try sliding
            let slideX = player.x + player.direction.x * player.speed;
            let slideY = player.y + player.direction.y * player.speed;
            
            if(!checkObstacleCollision(slideX, player.y)){
                player.x = slideX;
            } else if(!checkObstacleCollision(player.x, slideY)){
                player.y = slideY;
            }
        }
        
        // Update body
        player.body.unshift({x: player.x, y: player.y});
        if(player.body.length > player.length){
            player.body.pop();
        }
        
        // Check food collision
        for(let i = food.length - 1; i >= 0; i--){
            let f = food[i];
            if(Math.hypot(player.x - f.x, player.y - f.y) < 15){
                player.length += 4;
                player.xp += 10;
                food.splice(i, 1);
            }
        }
        
        // Level up
        if(player.xp >= player.level * 100){
            player.xp = 0;
            player.level++;
            player.length += 10;
            player.baseSpeed += 0.1;
        }
        
        // Check collision with other players
        Object.values(players).forEach(other => {
            if(other.id === player.id || other.dead) return;
            
            // Check if player hits other player's body
            for(let i = 3; i < other.body.length; i++){
                if(Math.hypot(player.x - other.body[i].x, player.y - other.body[i].y) < 12){
                    // Player dies
                    player.dead = true;
                    spawnFood(Math.floor(player.length / 2), player.x, player.y);
                    other.kills++;
                    other.xp += 50;
                    return;
                }
            }
        });
    });
    
    // Maintain food count (reduced)
    if(food.length < 150){ // Reduced from 300
        spawnFood(20); // Reduced from 50
    }
    
    // Create leaderboard
    let leaderboard = Object.values(players)
        .filter(p => !p.dead)
        .sort((a, b) => b.level - a.level || b.kills - a.kills)
        .slice(0, 10)
        .map(p => ({
            id: p.id,
            username: p.username,
            level: p.level,
            kills: p.kills
        }));
    
    // Send update to all clients
    io.emit('update', {
        players: players,
        food: food,
        leaderboard: leaderboard
    });
}

// Serve static files (optional - for hosting HTML on same server)
app.use(express.static('public'));

app.get('/', (req, res) => {
    res.send(`
        <h1>SNAKEY Multiplayer Server (OPTIMIZED)</h1>
        <p>Server is running! ✅</p>
        <p>Connected players: ${Object.keys(players).length}</p>
        <p>Tick rate: ${TICK_RATE}/sec (optimized for free hosting)</p>
        <p>To play, open SNAKEY_MULTIPLAYER.html and connect to this server.</p>
    `);
});

// Start server
initWorld();
setInterval(gameLoop, 1000 / TICK_RATE);

http.listen(PORT, () => {
    console.log(`🐍 SNAKEY Server (OPTIMIZED) running on port ${PORT}`);
    console.log(`Tick rate: ${TICK_RATE}/sec`);
    console.log(`Local: http://localhost:${PORT}`);
});
