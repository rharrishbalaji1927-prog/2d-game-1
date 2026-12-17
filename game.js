/**
 * FROZEN EXPEDITION — 2D Arctic Adventure
 * Modular Vanilla JavaScript Engine (Pixel-Art Canvas)
 */

(() => {
  'use strict';

  /* ========================================================================
     1. CONFIGURATION & PALETTE
     ======================================================================== */
  const CONFIG = {
    WIDTH: 480,
    HEIGHT: 270,
    GROUND_Y: 222,
    GRAVITY: 820,
    PLAYER_SPEED: 135,
    JUMP_FORCE: -305,
    COYOTE_TIME: 0.1,
    JUMP_BUFFER: 0.1,
    WARMTH_DRAIN_PER_SEC: 3.1,
    SHARD_WARMTH_GAIN: 14,
    CAMPFIRE_WARMTH_RATE: 32,
    HAZARD_DAMAGE: 24,
    MAX_WARMTH: 100,
    STORAGE_KEY: 'frozen_expedition_best_m',
  };

  const PALETTE = {
    skyTop: '#040b18',
    skyMid: '#0a1c36',
    skyHorizon: '#123257',
    auroraGreen: '#34d399',
    auroraCyan: '#22d3ee',
    mountainFar: '#0d2340',
    mountainNear: '#153459',
    snowTop: '#e8f7ff',
    snowShade: '#a5d8ff',
    iceDeep: '#1d4e78',
    iceDark: '#0b223b',
    shardCore: '#ffffff',
    shardMid: '#67e8f9',
    shardEdge: '#0ea5e9',
    ember: '#fb923c',
    flame: '#fde047',
    parka: '#0284c7',
    parkaDark: '#075985',
    scarf: '#f97316',
    skin: '#fde68a',
  };

  const GAME_STATE = {
    TITLE: 'TITLE',
    PLAYING: 'PLAYING',
    PAUSED: 'PAUSED',
    GAME_OVER: 'GAME_OVER',
  };

  /* ========================================================================
     2. INPUT MANAGER
     ======================================================================== */
  class InputManager {
    constructor() {
      this.keys = new Set();
      this.justPressed = new Set();
      this._bindEvents();
    }

    _bindEvents() {
      window.addEventListener('keydown', (e) => {
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
          e.preventDefault();
        }
        if (!this.keys.has(e.code)) {
          this.justPressed.add(e.code);
        }
        this.keys.add(e.code);
      });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });

      window.addEventListener('blur', () => {
        this.keys.clear();
        this.justPressed.clear();
      });
    }

    isDown(codes) {
      return codes.some((code) => this.keys.has(code));
    }

    wasPressed(codes) {
      return codes.some((code) => this.justPressed.has(code));
    }

    endFrame() {
      this.justPressed.clear();
    }
  }

  /* ========================================================================
     3. RETRO 8-BIT SOUND SYNTHESIZER (Web Audio API)
     ======================================================================== */
  class SoundFX {
    constructor() {
      this.ctx = null;
    }

    _ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    _tone(freq, endFreq, duration, type = 'square', gainVal = 0.06) {
      this._ensureContext();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);

      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    start() {
      this._tone(330, 660, 0.14, 'square', 0.05);
      setTimeout(() => this._tone(523, 880, 0.16, 'square', 0.05), 90);
    }

    jump() {
      this._tone(210, 440, 0.11, 'square', 0.045);
    }

    shard() {
      this._tone(587, 1046, 0.12, 'triangle', 0.07);
    }

    hurt() {
      this._tone(180, 75, 0.18, 'sawtooth', 0.06);
    }

    gameOver() {
      this._tone(260, 90, 0.35, 'sawtooth', 0.06);
    }
  }

  /* ========================================================================
     4. PARTICLE SYSTEM
     ======================================================================== */
  class ParticleSystem {
    constructor() {
      this.particles = [];
    }

    spawn(x, y, count, options = {}) {
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x,
          y,
          vx: (Math.random() - 0.5) * (options.spreadX ?? 60),
          vy: (Math.random() - 0.8) * (options.spreadY ?? 60),
          life: options.life ?? 0.45,
          maxLife: options.life ?? 0.45,
          size: options.size ?? 2,
          color: options.color ?? PALETTE.snowTop,
          gravity: options.gravity ?? 90,
        });
      }
    }

    update(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }

    render(ctx, cameraX) {
      for (const p of this.particles) {
        const screenX = Math.floor(p.x - cameraX);
        const screenY = Math.floor(p.y);
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(screenX, screenY, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }

    clear() {
      this.particles.length = 0;
    }
  }

  /* ========================================================================
     5. ARCTIC PARALLAX BACKDROP & SNOWFALL
     ======================================================================== */
  class ArcticBackdrop {
    constructor() {
      this.stars = Array.from({ length: 48 }, () => ({
        x: Math.floor(Math.random() * CONFIG.WIDTH),
        y: Math.floor(Math.random() * 135),
        phase: Math.random() * Math.PI * 2,
        size: Math.random() > 0.82 ? 2 : 1,
      }));

      this.snowflakes = Array.from({ length: 75 }, () => ({
        x: Math.random() * CONFIG.WIDTH,
        y: Math.random() * CONFIG.HEIGHT,
        speedY: 18 + Math.random() * 28,
        drift: -10 - Math.random() * 18,
        size: Math.random() > 0.78 ? 2 : 1,
      }));
    }

    update(dt) {
      for (const flake of this.snowflakes) {
        flake.y += flake.speedY * dt;
        flake.x += flake.drift * dt;

        if (flake.y > CONFIG.HEIGHT) {
          flake.y = -2;
          flake.x = Math.random() * CONFIG.WIDTH;
        }
        if (flake.x < -2) {
          flake.x = CONFIG.WIDTH + 1;
        }
      }
    }

    render(ctx, cameraX, time) {
      // 1. Night Sky Gradient Bands (Pixelated Dither Feel)
      const grad = ctx.createLinearGradient(0, 0, 0, CONFIG.HEIGHT);
      grad.addColorStop(0, PALETTE.skyTop);
      grad.addColorStop(0.55, PALETTE.skyMid);
      grad.addColorStop(1, PALETTE.skyHorizon);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

      // 2. Moon
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(388, 28, 20, 20);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(386, 32, 24, 12);
      ctx.fillStyle = PALETTE.skyTop;
      ctx.fillRect(388, 28, 2, 2);
      ctx.fillRect(406, 28, 2, 2);
      ctx.fillRect(388, 46, 2, 2);
      ctx.fillRect(406, 46, 2, 2);

      // 3. Twinkling Stars
      for (const s of this.stars) {
        const twinkle = Math.sin(time * 2.5 + s.phase);
        if (twinkle > -0.35) {
          ctx.fillStyle = twinkle > 0.5 ? '#ffffff' : '#7dd3fc';
          ctx.fillRect(s.x, s.y, s.size, s.size);
        }
      }

      // 4. Aurora Borealis Ribbons
      for (let x = 0; x < CONFIG.WIDTH; x += 4) {
        const wave = Math.sin(x * 0.025 + time * 0.8) * 14 + Math.cos(x * 0.012 - time * 0.5) * 10;
        const baseY = 48 + wave;
        const height = 28 + Math.sin(x * 0.04 + time * 1.4) * 10;

        ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
        ctx.fillRect(x, Math.floor(baseY), 4, Math.floor(height));
        ctx.fillStyle = 'rgba(34, 211, 238, 0.12)';
        ctx.fillRect(x, Math.floor(baseY + 8), 4, Math.floor(height * 0.55));
      }

      // 5. Parallax Mountain Ranges
      this._drawMountains(ctx, cameraX * 0.12, 168, 72, 95, PALETTE.mountainFar);
      this._drawMountains(ctx, cameraX * 0.28, 186, 56, 68, PALETTE.mountainNear);

      // 6. Snowfall
      ctx.fillStyle = 'rgba(232, 247, 255, 0.85)';
      for (const flake of this.snowflakes) {
        ctx.fillRect(Math.floor(flake.x), Math.floor(flake.y), flake.size, flake.size);
      }
    }

    _drawMountains(ctx, offset, baseY, peakHeight, span, color) {
      const startIndex = Math.floor(offset / span) - 1;
      const count = Math.ceil(CONFIG.WIDTH / span) + 3;

      ctx.fillStyle = color;
      for (let i = startIndex; i < startIndex + count; i++) {
        const x = Math.floor(i * span - offset);
        const hMod = ((Math.abs(i * 37) % 5) - 2) * 8;
        const peakY = baseY - peakHeight - hMod;

        ctx.beginPath();
        ctx.moveTo(x, CONFIG.HEIGHT);
        ctx.lineTo(x + span * 0.5, peakY);
        ctx.lineTo(x + span, CONFIG.HEIGHT);
        ctx.closePath();
        ctx.fill();

        // Snow cap
        ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
        ctx.beginPath();
        ctx.moveTo(x + span * 0.5, peakY);
        ctx.lineTo(x + span * 0.35, peakY + 18);
        ctx.lineTo(x + span * 0.65, peakY + 18);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = color;
      }
    }
  }

  /* ========================================================================
     6. WORLD & PROCEDURAL LEVEL GENERATOR
     ======================================================================== */
  class World {
    constructor() {
      this.platforms = [];
      this.shards = [];
      this.hazards = [];
      this.campfires = [];
      this.generatedUntilX = 0;
      this.reset();
    }

    reset() {
      this.platforms = [];
      this.shards = [];
      this.hazards = [];
      this.campfires = [];

      // Safe starting tundra
      this.platforms.push({
        x: -120,
        y: CONFIG.GROUND_Y,
        w: 440,
        h: CONFIG.HEIGHT - CONFIG.GROUND_Y + 20,
      });

      this.campfires.push({ x: 110, y: CONFIG.GROUND_Y });
      this.shards.push({ x: 210, y: CONFIG.GROUND_Y - 26, collected: false, bobOffset: 0 });
      this.shards.push({ x: 245, y: CONFIG.GROUND_Y - 38, collected: false, bobOffset: 1.2 });

      this.generatedUntilX = 320;
      this.ensureAhead(CONFIG.WIDTH * 2);
    }

    ensureAhead(targetX) {
      while (this.generatedUntilX < targetX) {
        this._spawnChunk();
      }
    }

    _spawnChunk() {
      const gap = 36 + Math.floor(Math.random() * 44);
      const startX = this.generatedUntilX + gap;
      const width = 140 + Math.floor(Math.random() * 170);
      const heightOffset = Math.floor((Math.random() - 0.5) * 44);
      const y = Math.max(168, Math.min(232, CONFIG.GROUND_Y + heightOffset));

      this.platforms.push({
        x: startX,
        y,
        w: width,
        h: CONFIG.HEIGHT - y + 20,
      });

      // Elevated ice ledge on wider platforms
      if (width > 200 && Math.random() > 0.35) {
        const ledgeW = 64 + Math.floor(Math.random() * 40);
        const ledgeX = startX + Math.floor((width - ledgeW) * 0.5);
        const ledgeY = y - 46;
        this.platforms.push({ x: ledgeX, y: ledgeY, w: ledgeW, h: 12 });
        this.shards.push({
          x: ledgeX + Math.floor(ledgeW / 2),
          y: ledgeY - 18,
          collected: false,
          bobOffset: Math.random() * 6,
        });
      }

      // Shards along the path
      const shardCount = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < shardCount; i++) {
        this.shards.push({
          x: startX + 35 + i * 32,
          y: y - 22 - (i % 2) * 14,
          collected: false,
          bobOffset: Math.random() * Math.PI * 2,
        });
      }

      // Icicle / Frost Spike Hazard
      if (width > 165 && Math.random() > 0.3) {
        this.hazards.push({
          x: startX + Math.floor(width * 0.62),
          y,
          w: 16,
          h: 14,
        });
      }

      // Periodic Campfire Checkpoint
      if (Math.random() > 0.65) {
        this.campfires.push({
          x: startX + 28,
          y,
        });
      }

      this.generatedUntilX = startX + width;
    }

    cullBehind(minX) {
      this.platforms = this.platforms.filter((p) => p.x + p.w > minX);
      this.shards = this.shards.filter((s) => !s.collected && s.x > minX);
      this.hazards = this.hazards.filter((h) => h.x + h.w > minX);
      this.campfires = this.campfires.filter((c) => c.x + 24 > minX);
    }

    render(ctx, cameraX, time) {
      // Platforms (Snow & Glacial Ice)
      for (const p of this.platforms) {
        const sx = Math.floor(p.x - cameraX);
        if (sx + p.w < -10 || sx > CONFIG.WIDTH + 10) continue;

        // Ice body
        ctx.fillStyle = PALETTE.iceDark;
        ctx.fillRect(sx, p.y, p.w, p.h);

        ctx.fillStyle = PALETTE.iceDeep;
        ctx.fillRect(sx + 2, p.y + 4, Math.max(0, p.w - 4), Math.max(0, p.h - 4));

        // Snow cap
        ctx.fillStyle = PALETTE.snowShade;
        ctx.fillRect(sx, p.y + 4, p.w, 4);
        ctx.fillStyle = PALETTE.snowTop;
        ctx.fillRect(sx, p.y, p.w, 4);
      }

      // Campfires
      for (const c of this.campfires) {
        const sx = Math.floor(c.x - cameraX);
        if (sx < -20 || sx > CONFIG.WIDTH + 20) continue;

        // Warm glow
        const flicker = Math.sin(time * 12 + c.x) * 2;
        ctx.fillStyle = 'rgba(251, 146, 60, 0.16)';
        ctx.fillRect(sx - 12, c.y - 24, 34, 24);

        // Logs
        ctx.fillStyle = '#78350f';
        ctx.fillRect(sx, c.y - 4, 12, 4);
        // Flame
        ctx.fillStyle = PALETTE.ember;
        ctx.fillRect(sx + 2, c.y - 11 + Math.floor(flicker * 0.5), 8, 7);
        ctx.fillStyle = PALETTE.flame;
        ctx.fillRect(sx + 4, c.y - 9 + Math.floor(flicker), 4, 5);
      }

      // Frost Spikes (Hazards)
      for (const h of this.hazards) {
        const sx = Math.floor(h.x - cameraX);
        if (sx < -20 || sx > CONFIG.WIDTH + 20) continue;

        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(sx + 2, h.y - 10, 4, 10);
        ctx.fillRect(sx + 10, h.y - 12, 4, 12);
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(sx + 3, h.y - 13, 2, 4);
        ctx.fillRect(sx + 11, h.y - 15, 2, 5);
      }

      // Aurora Shards
      for (const s of this.shards) {
        if (s.collected) continue;
        const sx = Math.floor(s.x - cameraX);
        if (sx < -16 || sx > CONFIG.WIDTH + 16) continue;

        const bob = Math.round(Math.sin(time * 4 + s.bobOffset) * 3);
        const sy = Math.floor(s.y + bob);

        ctx.fillStyle = PALETTE.shardEdge;
        ctx.fillRect(sx - 4, sy - 6, 8, 12);
        ctx.fillStyle = PALETTE.shardMid;
        ctx.fillRect(sx - 3, sy - 8, 6, 16);
        ctx.fillStyle = PALETTE.shardCore;
        ctx.fillRect(sx - 1, sy - 5, 2, 10);
      }
    }
  }

  /* ========================================================================
     7. PLAYER (ARCTIC EXPLORER)
     ======================================================================== */
  class Player {
    constructor() {
      this.w = 14;
      this.h = 20;
      this.reset();
    }

    reset() {
      this.x = 64;
      this.y = CONFIG.GROUND_Y - this.h;
      this.vx = 0;
      this.vy = 0;
      this.facing = 1;
      this.onGround = false;
      this.coyoteTimer = 0;
      this.jumpBuffer = 0;
      this.warmth = CONFIG.MAX_WARMTH;
      this.shards = 0;
      this.invulnTimer = 0;
      this.animTimer = 0;
    }

    update(dt, input, world, particles, sfx) {
      // Horizontal movement
      const moveLeft = input.isDown(['ArrowLeft', 'KeyA']);
      const moveRight = input.isDown(['ArrowRight', 'KeyD']);
      const dir = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

      if (dir !== 0) {
        this.facing = dir;
        this.vx = dir * CONFIG.PLAYER_SPEED;
        this.animTimer += dt * 10;
        if (this.onGround && Math.random() < 0.25) {
          particles.spawn(this.x + this.w / 2, this.y + this.h, 1, {
            spreadX: 20,
            spreadY: 20,
            life: 0.25,
            color: PALETTE.snowTop,
          });
        }
      } else {
        this.vx *= 0.72;
        if (Math.abs(this.vx) < 4) this.vx = 0;
      }

      // Jump buffering & coyote time
      if (input.wasPressed(['Space', 'ArrowUp', 'KeyW'])) {
        this.jumpBuffer = CONFIG.JUMP_BUFFER;
      } else {
        this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
      }

      if (this.onGround) {
        this.coyoteTimer = CONFIG.COYOTE_TIME;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }

      if (this.jumpBuffer > 0 && this.coyoteTimer > 0) {
        this.vy = CONFIG.JUMP_FORCE;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        sfx.jump();
        particles.spawn(this.x + this.w / 2, this.y + this.h, 5, {
          spreadX: 50,
          spreadY: 35,
          life: 0.35,
          color: PALETTE.snowShade,
        });
      }

      // Apply gravity
      this.vy += CONFIG.GRAVITY * dt;
      if (this.vy > 480) this.vy = 480;

      // Move X
      this.x += this.vx * dt;
      if (this.x < 0) this.x = 0;

      // Move Y & Platform Collision (one-way / solid top)
      const prevBottom = this.y + this.h;
      this.y += this.vy * dt;
      this.onGround = false;

      if (this.vy >= 0) {
        for (const p of world.platforms) {
          const withinX = this.x + this.w - 2 > p.x && this.x + 2 < p.x + p.w;
          const crossedTop = prevBottom <= p.y + 4 && this.y + this.h >= p.y;
          if (withinX && crossedTop) {
            this.y = p.y - this.h;
            this.vy = 0;
            this.onGround = true;
            break;
          }
        }
      }

      // Collect Aurora Shards
      for (const s of world.shards) {
        if (s.collected) continue;
        const dx = this.x + this.w / 2 - s.x;
        const dy = this.y + this.h / 2 - s.y;
        if (Math.abs(dx) < 12 && Math.abs(dy) < 14) {
          s.collected = true;
          this.shards += 1;
          this.warmth = Math.min(CONFIG.MAX_WARMTH, this.warmth + CONFIG.SHARD_WARMTH_GAIN);
          sfx.shard();
          particles.spawn(s.x, s.y, 10, {
            spreadX: 85,
            spreadY: 85,
            life: 0.45,
            color: PALETTE.shardMid,
            gravity: 20,
          });
        }
      }

      // Campfire Warmth Recovery
      let nearFire = false;
      for (const c of world.campfires) {
        if (Math.abs(this.x + this.w / 2 - (c.x + 6)) < 26 && Math.abs(this.y + this.h - c.y) < 28) {
          nearFire = true;
          this.warmth = Math.min(CONFIG.MAX_WARMTH, this.warmth + CONFIG.CAMPFIRE_WARMTH_RATE * dt);
          if (Math.random() < 0.25) {
            particles.spawn(c.x + 6, c.y - 10, 1, {
              spreadX: 18,
              spreadY: 40,
              life: 0.4,
              color: PALETTE.ember,
              gravity: -30,
            });
          }
        }
      }

      // Ambient Arctic Cold Drain
      if (!nearFire) {
        this.warmth = Math.max(0, this.warmth - CONFIG.WARMTH_DRAIN_PER_SEC * dt);
      }

      // Hazard Collision
      if (this.invulnTimer > 0) {
        this.invulnTimer -= dt;
      } else {
        for (const h of world.hazards) {
          const hitX = this.x + this.w - 2 > h.x && this.x + 2 < h.x + h.w;
          const hitY = this.y + this.h > h.y - h.h && this.y < h.y;
          if (hitX && hitY) {
            this.warmth = Math.max(0, this.warmth - CONFIG.HAZARD_DAMAGE);
            this.invulnTimer = 1.0;
            this.vy = -190;
            sfx.hurt();
            particles.spawn(this.x + this.w / 2, this.y + this.h / 2, 10, {
              spreadX: 90,
              spreadY: 90,
              life: 0.4,
              color: '#f87171',
            });
            break;
          }
        }
      }
    }

    isDead() {
      return this.warmth <= 0 || this.y > CONFIG.HEIGHT + 36;
    }

    render(ctx, cameraX) {
      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 14) % 2 === 0) {
        return;
      }

      const sx = Math.floor(this.x - cameraX);
      const sy = Math.floor(this.y);
      const stride = this.onGround && Math.abs(this.vx) > 10 ? Math.sin(this.animTimer) * 2 : 0;

      // Boots
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(sx + 2, sy + 16 + Math.round(stride), 4, 4);
      ctx.fillRect(sx + 8, sy + 16 - Math.round(stride), 4, 4);

      // Parka Body
      ctx.fillStyle = PALETTE.parkaDark;
      ctx.fillRect(sx + 2, sy + 8, 10, 9);
      ctx.fillStyle = PALETTE.parka;
      ctx.fillRect(sx + 3, sy + 8, 8, 8);

      // Flowing Scarf
      ctx.fillStyle = PALETTE.scarf;
      const scarfTailX = this.facing > 0 ? sx - 3 : sx + 12;
      ctx.fillRect(sx + 3, sy + 8, 8, 2);
      ctx.fillRect(scarfTailX, sy + 9 + Math.round(stride * 0.5), 5, 2);

      // Hood & Face
      ctx.fillStyle = PALETTE.parka;
      ctx.fillRect(sx + 2, sy, 10, 8);
      ctx.fillStyle = PALETTE.snowTop;
      ctx.fillRect(sx + 3, sy + 1, 8, 6);

      // Goggles
      ctx.fillStyle = '#0f172a';
      const eyeX = this.facing > 0 ? sx + 6 : sx + 3;
      ctx.fillRect(eyeX, sy + 3, 5, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(eyeX + 1, sy + 4, 3, 1);
    }
  }

  /* ========================================================================
     8. MAIN GAME CONTROLLER
     ======================================================================== */
  class FrozenExpeditionGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d');
      this.canvas.width = CONFIG.WIDTH;
      this.canvas.height = CONFIG.HEIGHT;

      // UI Elements
      this.hud = document.getElementById('hud');
      this.warmthBar = document.getElementById('warmth-bar');
      this.shardCount = document.getElementById('shard-count');
      this.distanceValue = document.getElementById('distance-value');

      this.startScreen = document.getElementById('start-screen');
      this.statusScreen = document.getElementById('status-screen');
      this.statusTitle = document.getElementById('status-title');
      this.statusMessage = document.getElementById('status-message');
      this.statusStats = document.getElementById('status-stats');
      this.finalDistance = document.getElementById('final-distance');
      this.finalShards = document.getElementById('final-shards');
      this.bestDistance = document.getElementById('best-distance');

      this.startBtn = document.getElementById('start-btn');
      this.pauseBtn = document.getElementById('pause-btn');
      this.resumeBtn = document.getElementById('resume-btn');
      this.restartBtn = document.getElementById('restart-btn');

      // Core Subsystems
      this.input = new InputManager();
      this.sfx = new SoundFX();
      this.backdrop = new ArcticBackdrop();
      this.world = new World();
      this.player = new Player();
      this.particles = new ParticleSystem();

      this.state = GAME_STATE.TITLE;
      this.cameraX = 0;
      this.time = 0;
      this.lastFrameTime = performance.now();
      this.bestMeters = Number(localStorage.getItem(CONFIG.STORAGE_KEY) || 0);

      this._bindUI();
      this._loop = this._loop.bind(this);
      requestAnimationFrame(this._loop);
    }

    _bindUI() {
      this.startBtn.addEventListener('click', () => this.startNewExpedition());
      this.pauseBtn.addEventListener('click', () => this.togglePause());
      this.resumeBtn.addEventListener('click', () => this.togglePause());
      this.restartBtn.addEventListener('click', () => this.startNewExpedition());
    }

    startNewExpedition() {
      this.sfx.start();
      this.world.reset();
      this.player.reset();
      this.particles.clear();
      this.cameraX = 0;
      this.state = GAME_STATE.PLAYING;

      this.startScreen.classList.add('hidden');
      this.statusScreen.classList.add('hidden');
      this.hud.classList.remove('hidden');
      this._updateHUD();
    }

    togglePause() {
      if (this.state === GAME_STATE.PLAYING) {
        this.state = GAME_STATE.PAUSED;
        this.statusTitle.textContent = 'PAUSED';
        this.statusMessage.textContent = 'Take shelter from the blizzard.';
        this.statusStats.classList.add('hidden');
        this.resumeBtn.classList.remove('hidden');
        this.statusScreen.classList.remove('hidden');
      } else if (this.state === GAME_STATE.PAUSED) {
        this.state = GAME_STATE.PLAYING;
        this.statusScreen.classList.add('hidden');
      }
    }

    triggerGameOver() {
      this.state = GAME_STATE.GAME_OVER;
      this.sfx.gameOver();

      const meters = Math.max(0, Math.floor((this.player.x - 64) / 10));
      if (meters > this.bestMeters) {
        this.bestMeters = meters;
        localStorage.setItem(CONFIG.STORAGE_KEY, String(this.bestMeters));
      }

      this.statusTitle.textContent = 'FROZEN IN THE NIGHT';
      this.statusMessage.textContent =
        this.player.warmth <= 0
          ? 'Your warmth faded in the arctic gale.'
          : 'You slipped into a glacial crevasse.';
      this.finalDistance.textContent = `${meters}m`;
      this.finalShards.textContent = String(this.player.shards);
      this.bestDistance.textContent = `${this.bestMeters}m`;

      this.statusStats.classList.remove('hidden');
      this.resumeBtn.classList.add('hidden');
      this.statusScreen.classList.remove('hidden');
    }

    _updateHUD() {
      const meters = Math.max(0, Math.floor((this.player.x - 64) / 10));
      this.warmthBar.style.width = `${Math.round(this.player.warmth)}%`;
      this.shardCount.textContent = String(this.player.shards);
      this.distanceValue.textContent = `${meters}m`;
    }

    _update(dt) {
      this.time += dt;
      this.backdrop.update(dt);

      if (this.state === GAME_STATE.TITLE) {
        // Gentle camera drift on title screen
        this.cameraX += 18 * dt;
        this.world.ensureAhead(this.cameraX + CONFIG.WIDTH * 1.5);
        this.world.cullBehind(this.cameraX - 200);
        return;
      }

      if (this.input.wasPressed(['KeyP', 'Escape'])) {
        if (this.state === GAME_STATE.PLAYING || this.state === GAME_STATE.PAUSED) {
          this.togglePause();
        }
      }

      if (this.state !== GAME_STATE.PLAYING) {
        return;
      }

      this.player.update(dt, this.input, this.world, this.particles, this.sfx);
      this.particles.update(dt);

      // Smooth follow camera
      const targetCamX = Math.max(0, this.player.x - CONFIG.WIDTH * 0.32);
      this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 8);

      this.world.ensureAhead(this.cameraX + CONFIG.WIDTH * 1.6);
      this.world.cullBehind(this.cameraX - 220);

      this._updateHUD();

      if (this.player.isDead()) {
        this.triggerGameOver();
      }
    }

    _render() {
      this.ctx.imageSmoothingEnabled = false;
      this.backdrop.render(this.ctx, this.cameraX, this.time);
      this.world.render(this.ctx, this.cameraX, this.time);
      this.particles.render(this.ctx, this.cameraX);

      if (this.state !== GAME_STATE.TITLE) {
        this.player.render(this.ctx, this.cameraX);
      }
    }

    _loop(now) {
      const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
      this.lastFrameTime = now;

      this._update(dt);
      this._render();
      this.input.endFrame();

      requestAnimationFrame(this._loop);
    }
  }

  /* ========================================================================
     9. BOOTSTRAP
     ======================================================================== */
  window.addEventListener('DOMContentLoaded', () => {
    new FrozenExpeditionGame();
  });
})();
