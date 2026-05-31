class Phase {
    constructor(type, density, viscosity, surfaceTension, color) {
        this.type = type;
        this.density = density;
        this.viscosity = viscosity;
        this.surfaceTension = surfaceTension;
        this.color = color;
    }
}

const PHASES = {
    INK: new Phase('ink', 1000, 5e-3, 40e-3, 'rgba(0, 150, 255, '),
    AIR: new Phase('air', 1.2, 1.8e-5, 0, 'rgba(200, 200, 255, ')
};

class VOFAdvection {
    constructor(gridSize) {
        this.gridSize = gridSize;
        this.volumeFraction = [];
        this.velocityX = [];
        this.velocityY = [];
        this.curvature = [];
        this.initGrid();
    }

    initGrid() {
        for (let i = 0; i < this.gridSize; i++) {
            this.volumeFraction[i] = [];
            this.velocityX[i] = [];
            this.velocityY[i] = [];
            this.curvature[i] = [];
            for (let j = 0; j < this.gridSize; j++) {
                this.volumeFraction[i][j] = 0;
                this.velocityX[i][j] = 0;
                this.velocityY[i][j] = 0;
                this.curvature[i][j] = 0;
            }
        }
    }

    placeDroplet(centerX, centerY, radius) {
        const rSq = radius * radius;
        for (let i = 0; i < this.gridSize; i++) {
            for (let j = 0; j < this.gridSize; j++) {
                const dx = i - centerX;
                const dy = j - centerY;
                const distSq = dx * dx + dy * dy;
                if (distSq < rSq * 0.95) {
                    this.volumeFraction[i][j] = 1;
                } else if (distSq < rSq * 1.05) {
                    this.volumeFraction[i][j] = 1 - (distSq - rSq * 0.95) / (rSq * 0.1);
                }
            }
        }
    }

    advect(dt, gravity) {
        const newFrac = JSON.parse(JSON.stringify(this.volumeFraction));
        
        for (let i = 1; i < this.gridSize - 1; i++) {
            for (let j = 1; j < this.gridSize - 1; j++) {
                const vx = this.velocityX[i][j];
                const vy = this.velocityY[i][j] + gravity * dt;
                
                const upX = i - vx * dt;
                const upY = j - vy * dt;
                
                const i0 = Math.floor(upX);
                const j0 = Math.floor(upY);
                const fx = upX - i0;
                const fy = upY - j0;
                
                if (i0 >= 0 && i0 < this.gridSize - 1 && j0 >= 0 && j0 < this.gridSize - 1) {
                    const f00 = this.volumeFraction[i0][j0];
                    const f10 = this.volumeFraction[i0 + 1][j0];
                    const f01 = this.volumeFraction[i0][j0 + 1];
                    const f11 = this.volumeFraction[i0 + 1][j0 + 1];
                    
                    newFrac[i][j] = f00 * (1 - fx) * (1 - fy) +
                                   f10 * fx * (1 - fy) +
                                   f01 * (1 - fx) * fy +
                                   f11 * fx * fy;
                }
            }
        }
        
        this.volumeFraction = newFrac;
        this.applyInterfaceForces();
    }

    applyInterfaceForces() {
        for (let i = 1; i < this.gridSize - 1; i++) {
            for (let j = 1; j < this.gridSize - 1; j++) {
                const f = this.volumeFraction[i][j];
                if (f > 0.01 && f < 0.99) {
                    const gradX = (this.volumeFraction[i + 1][j] - this.volumeFraction[i - 1][j]) / 2;
                    const gradY = (this.volumeFraction[i][j + 1] - this.volumeFraction[i][j - 1]) / 2;
                    const gradMag = Math.sqrt(gradX * gradX + gradY * gradY);
                    
                    if (gradMag > 0.01) {
                        this.curvature[i][j] = this.calculateCurvature(i, j);
                        const forceMag = this.curvature[i][j] * 0.1;
                        this.velocityX[i][j] -= gradX / gradMag * forceMag;
                        this.velocityY[i][j] -= gradY / gradMag * forceMag;
                    }
                }
            }
        }
    }

    calculateCurvature(i, j) {
        const fxx = this.volumeFraction[i + 1][j] - 2 * this.volumeFraction[i][j] + this.volumeFraction[i - 1][j];
        const fyy = this.volumeFraction[i][j + 1] - 2 * this.volumeFraction[i][j] + this.volumeFraction[i][j - 1];
        const fxy = (this.volumeFraction[i + 1][j + 1] - this.volumeFraction[i + 1][j - 1] -
                     this.volumeFraction[i - 1][j + 1] + this.volumeFraction[i - 1][j - 1]) / 4;
        const fx = (this.volumeFraction[i + 1][j] - this.volumeFraction[i - 1][j]) / 2;
        const fy = (this.volumeFraction[i][j + 1] - this.volumeFraction[i][j - 1]) / 2;
        
        const num = (1 + fx * fx) * fyy - 2 * fx * fy * fxy + (1 + fy * fy) * fxx;
        const den = Math.pow(1 + fx * fx + fy * fy, 1.5);
        
        return den > 0.001 ? num / den : 0;
    }

    getInterfacePoints() {
        const points = [];
        const threshold = 0.5;
        
        for (let i = 1; i < this.gridSize - 1; i++) {
            for (let j = 1; j < this.gridSize - 1; j++) {
                const f00 = this.volumeFraction[i][j];
                const f10 = this.volumeFraction[i + 1][j];
                const f01 = this.volumeFraction[i][j + 1];
                
                if ((f00 - threshold) * (f10 - threshold) < 0) {
                    const t = (threshold - f00) / (f10 - f00);
                    points.push({ x: i + t, y: j });
                }
                if ((f00 - threshold) * (f01 - threshold) < 0) {
                    const t = (threshold - f00) / (f01 - f00);
                    points.push({ x: i, y: j + t });
                }
            }
        }
        return points;
    }
}

class ContactAngleHysteresis {
    constructor(staticAngle, hysteresisWidth = 20) {
        this.staticAngle = staticAngle * Math.PI / 180;
        this.hysteresisWidth = hysteresisWidth * Math.PI / 180;
        this.advancingAngle = this.staticAngle + this.hysteresisWidth / 2;
        this.recedingAngle = this.staticAngle - this.hysteresisWidth / 2;
        this.currentAngle = this.staticAngle;
        this.pinned = false;
        this.contactLineSpeed = 0;
    }

    update(contactLineVelocity, spreading) {
        this.contactLineSpeed = contactLineVelocity;
        
        const ca = Math.abs(contactLineVelocity);
        const capillarySpeed = 0.1;
        const caNorm = ca / (ca + capillarySpeed);
        
        if (spreading && contactLineVelocity > 0.001) {
            this.currentAngle = this.recedingAngle + 
                (this.advancingAngle - this.recedingAngle) * caNorm;
            this.pinned = false;
        } else if (!spreading && contactLineVelocity < -0.001) {
            this.currentAngle = this.advancingAngle - 
                (this.advancingAngle - this.recedingAngle) * caNorm;
            this.pinned = false;
        } else {
            if (this.currentAngle > this.advancingAngle * 1.05) {
                this.pinned = false;
            } else if (this.currentAngle < this.recedingAngle * 0.95) {
                this.pinned = false;
            } else {
                this.pinned = true;
            }
        }
        
        this.currentAngle = Math.max(this.recedingAngle * 0.8, 
                                    Math.min(this.currentAngle, this.advancingAngle * 1.2));
    }

    getEffectiveAngle() {
        return this.currentAngle;
    }

    isPinned() {
        return this.pinned;
    }
}

class BreakupMechanism {
    constructor() {
        this.droplets = [];
        this.breakupThreshold = 0.1;
        this.wavelength = 0;
    }

    calculateRTGrowthRate(waveNumber, densityRatio, surfaceTension, acceleration) {
        const rhoRatio = densityRatio;
        const growthRateSq = waveNumber * acceleration * rhoRatio - 
                           Math.pow(waveNumber, 3) * surfaceTension;
        return growthRateSq > 0 ? Math.sqrt(growthRateSq) : 0;
    }

    checkRayleighTaylor(droplet, dt, acceleration) {
        const radius = droplet.radius;
        const optimalWaveNumber = Math.sqrt(droplet.density * acceleration / 
                                           droplet.surfaceTension / 3);
        const optimalWavelength = 2 * Math.PI / optimalWaveNumber;
        
        const growthRate = this.calculateRTGrowthRate(optimalWaveNumber, 0.001, 
                                                      droplet.surfaceTension, acceleration);
        
        if (growthRate * dt > this.breakupThreshold && droplet.we > 40) {
            return this.createFragments(droplet, optimalWavelength, 'rt');
        }
        return [];
    }

    checkJetBreakup(droplet, dt) {
        if (droplet.phase === 'jet' && droplet.we > 10) {
            const wavelength = 4.5 * droplet.radius * Math.PI;
            const breakupTime = wavelength / Math.abs(droplet.vx);
            
            if (droplet.lifetime > breakupTime * 0.5) {
                return this.createFragments(droplet, wavelength, 'jet');
            }
        }
        return [];
    }

    checkBagBreakup(droplet, dt) {
        if (droplet.we > 80 && droplet.re > 300) {
            droplet.bagThickness = (droplet.bagThickness || droplet.radius) - dt * 50;
            
            if (droplet.bagThickness < droplet.radius * 0.1) {
                return this.createFragments(droplet, droplet.radius * 0.5, 'bag');
            }
        }
        return [];
    }

    createFragments(parentDroplet, wavelength, type) {
        const fragments = [];
        const numFragments = type === 'bag' ? 8 : type === 'rt' ? 4 : 3;
        const sizeRatio = type === 'bag' ? 0.08 : type === 'rt' ? 0.12 : 0.15;
        
        for (let i = 0; i < numFragments; i++) {
            const angle = (i / numFragments) * Math.PI * 2 + Math.random() * 0.5;
            const radius = parentDroplet.radius * sizeRatio * (0.8 + Math.random() * 0.4);
            
            fragments.push({
                x: parentDroplet.x + Math.cos(angle) * parentDroplet.radius * 1.2,
                y: parentDroplet.y + Math.sin(angle) * parentDroplet.radius * 0.8,
                vx: parentDroplet.vx + Math.cos(angle) * (2 + Math.random() * 3),
                vy: parentDroplet.vy + Math.sin(angle) * (1 + Math.random() * 2) - 2,
                radius: radius,
                volume: (4/3) * Math.PI * Math.pow(radius, 3),
                type: type,
                life: 1.0,
                oscillationPhase: Math.random() * Math.PI * 2
            });
        }
        
        return fragments;
    }

    updateDroplets(dt, substrateY) {
        const newDroplets = [];
        
        for (const drop of this.droplets) {
            drop.life -= dt * 0.5;
            
            if (drop.life <= 0) continue;
            
            drop.vy += 9.8 * dt * 500;
            drop.x += drop.vx * dt * 1e6 * 0.3;
            drop.y += drop.vy * dt * 1e6 * 0.3;
            drop.oscillationPhase += dt * 1e6 * 10;
            
            if (drop.y + drop.radius >= substrateY) {
                drop.y = substrateY - drop.radius;
                drop.vy *= -0.2;
                drop.vx *= 0.7;
                drop.life -= 0.1;
            }
            
            if (drop.life > 0.1 && drop.radius > 0.5) {
                newDroplets.push(drop);
            }
        }
        
        this.droplets = newDroplets;
    }

    addDroplets(fragments) {
        this.droplets.push(...fragments);
    }
}

class MultiphaseDroplet {
    constructor(params) {
        this.volume = params.volume * 1e-12;
        this.initialRadius = Math.pow((3 * this.volume) / (4 * Math.PI), 1/3);
        this.radius = this.initialRadius;
        this.x = 0;
        this.y = 0;
        this.vx = 0;
        this.vy = params.velocity;
        this.density = 1000;
        this.viscosity = params.viscosity * 1e-3;
        this.surfaceTension = params.tension * 1e-3;
        
        this.re = this.density * this.vy * 2 * this.initialRadius / this.viscosity;
        this.we = this.density * this.vy * this.vy * 2 * this.initialRadius / this.surfaceTension;
        this.oh = Math.sqrt(this.we) / this.re;
        
        this.contactAngleModel = new ContactAngleHysteresis(params.contactAngle, 15);
        this.breakupModel = new BreakupMechanism();
        
        const gridSize = 64;
        this.vof = new VOFAdvection(gridSize);
        this.vof.placeDroplet(gridSize / 2, gridSize / 2, gridSize / 4);
        
        this.phase = 'falling';
        this.spreadDiameter = 0;
        this.height = this.initialRadius * 2;
        this.maxSpreadDiameter = 0;
        this.spreadFactor = 0;
        this.impacted = false;
        this.lifetime = 0;
        this.contactLineSpeed = 0;
        this.prevRadius = this.initialRadius;
        
        this.bagThickness = this.initialRadius;
        this.deformation = 0;
    }

    update(dt, substrateY) {
        this.lifetime += dt;
        
        if (!this.impacted) {
            this.y += this.vy * dt * 1e6;
            
            this.deformation = Math.min(0.5, this.we * dt * 1000);
            this.vof.velocityX.forEach(row => row.fill(this.vx * dt * 100));
            this.vof.velocityY.forEach(row => row.fill(this.vy * dt * 100));
            this.vof.advect(dt, 0);
            
            if (this.y + this.radius * (1 + this.deformation) >= substrateY) {
                this.impacted = true;
                this.y = substrateY - this.radius * 0.3;
                this.phase = 'kinematic_spreading';
                this.onImpact();
            }
        } else {
            this.updateSpreading(dt, substrateY);
        }
        
        const rtFragments = this.breakupModel.checkRayleighTaylor(this, dt, 9.8);
        const bagFragments = this.breakupModel.checkBagBreakup(this, dt);
        this.breakupModel.addDroplets([...rtFragments, ...bagFragments]);
        this.breakupModel.updateDroplets(dt, substrateY);
        
        this.spreadFactor = this.spreadDiameter / (this.initialRadius * 2);
    }

    onImpact() {
        this.impactTime = this.lifetime;
    }

    updateSpreading(dt, substrateY) {
        const dtMicro = dt * 1e6;
        this.contactLineSpeed = (this.radius - this.prevRadius) / dt;
        this.prevRadius = this.radius;
        
        const isSpreading = this.contactLineSpeed > 0;
        this.contactAngleModel.update(this.contactLineSpeed, isSpreading);
        
        const effectiveAngle = this.contactAngleModel.getEffectiveAngle();
        
        if (this.phase === 'kinematic_spreading') {
            const spreadRate = this.calculateKinematicSpreadRate();
            
            if (!this.contactAngleModel.isPinned()) {
                this.radius += spreadRate * dtMicro * 0.5;
            }
            
            const targetSpread = this.initialRadius * (1 + 0.3 * Math.sqrt(this.we) * 
                        (1 - Math.cos(effectiveAngle)));
            
            if (this.radius >= targetSpread * 0.9) {
                this.phase = 'capillary_spreading';
            }
            
        } else if (this.phase === 'capillary_spreading') {
            const capillaryNumber = Math.abs(this.contactLineSpeed) * this.viscosity / this.surfaceTension;
            const spreadRate = (this.surfaceTension / this.viscosity) * 
                              Math.pow(Math.cos(effectiveAngle), 3) * 
                              (1 / this.radius) * 1e-6;
            
            if (!this.contactAngleModel.isPinned()) {
                this.radius += spreadRate * dtMicro * 2;
            }
            
            const equilibriumR = this.calculateEquilibriumRadius(effectiveAngle);
            if (this.radius >= equilibriumR * 0.95) {
                this.phase = 'equilibrium';
            }
            
        } else if (this.phase === 'equilibrium') {
            const equilibriumR = this.calculateEquilibriumRadius(effectiveAngle);
            this.radius += (equilibriumR - this.radius) * 0.01;
        }
        
        this.radius = Math.max(this.initialRadius * 0.3, this.radius);
        this.spreadDiameter = this.radius * 2;
        this.maxSpreadDiameter = Math.max(this.maxSpreadDiameter, this.spreadDiameter);
        this.height = this.calculateHeight(effectiveAngle);
        this.y = substrateY - this.height * 0.5;
    }

    calculateKinematicSpreadRate() {
        const weFactor = Math.sqrt(this.we) / (1 + Math.sqrt(this.we / 10));
        const reFactor = 1 / (1 + Math.pow(this.re / 100, 0.5));
        return this.vy * 0.6 * weFactor * reFactor;
    }

    calculateEquilibriumRadius(theta) {
        const V = this.volume;
        const denom = 2 - 3 * Math.cos(theta) + Math.pow(Math.cos(theta), 3);
        if (denom < 1e-10) return this.initialRadius * 5;
        const h = Math.pow(3 * V / Math.PI * Math.pow(Math.sin(theta), 3) / denom, 1/3);
        return h * Math.sin(theta) / (1 - Math.cos(theta));
    }

    calculateHeight(theta) {
        const r = this.radius;
        const hFromGeometry = 2 * r * Math.pow(Math.sin(theta / 2), 2) / Math.sin(theta);
        const hFromVolume = 3 * this.volume / (Math.PI * r * r);
        return Math.min(hFromGeometry, hFromVolume * 1.2);
    }

    getProfilePoints(numPoints = 72) {
        const points = [];
        const theta = this.contactAngleModel.getEffectiveAngle();
        const r = this.radius;
        const h = this.height;

        for (let i = 0; i <= numPoints; i++) {
            const angle = (i / numPoints) * Math.PI;
            const xOffset = r * Math.cos(angle);
            const yFactor = Math.pow(Math.sin(angle), 0.7);
            const yOffset = h * yFactor * 0.5;
            points.push({
                x: this.x + xOffset,
                y: this.y - yOffset + h / 2
            });
        }

        return points;
    }

    getSatelliteDroplets() {
        return this.breakupModel.droplets;
    }

    getCurrentAdvancingAngle() {
        return this.contactAngleModel.advancingAngle * 180 / Math.PI;
    }

    getCurrentRecedingAngle() {
        return this.contactAngleModel.recedingAngle * 180 / Math.PI;
    }

    getCurrentContactAngle() {
        return this.contactAngleModel.getEffectiveAngle() * 180 / Math.PI;
    }

    isContactLinePinned() {
        return this.contactAngleModel.isPinned();
    }
}

const canvas = document.getElementById('simulationCanvas');
const ctx = canvas.getContext('2d');

let simulationState = {
    running: false,
    time: 0,
    paramsId: null,
    snapshots: []
};

let params = {
    velocity: 5,
    contactAngle: 60,
    volume: 10,
    tension: 40,
    viscosity: 5
};

let droplet = null;

const SCALE = 3;
const SUBSTRATE_Y = 500;
const NOZZLE_Y = 100;
const CENTER_X = 450;

function drawNozzle() {
    const nozzleX = CENTER_X;
    const nozzleY = NOZZLE_Y;
    const nozzleWidth = 80;
    const nozzleHeight = 60;

    ctx.fillStyle = '#2a2a4a';
    ctx.strokeStyle = '#4a4a7a';
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.roundRect(nozzleX - nozzleWidth/2, nozzleY - nozzleHeight, nozzleWidth, nozzleHeight, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1a1a3a';
    ctx.fillRect(nozzleX - 15, nozzleY - 10, 30, 15);

    ctx.fillStyle = '#00d4ff';
    ctx.beginPath();
    ctx.moveTo(nozzleX - 8, nozzleY + 5);
    ctx.lineTo(nozzleX, nozzleY + 25);
    ctx.lineTo(nozzleX + 8, nozzleY + 5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#8a8aaa';
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('喷头', nozzleX, nozzleY - 25);
}

function drawSubstrate() {
    const substrateY = SUBSTRATE_Y;

    const gradient = ctx.createLinearGradient(0, substrateY, 0, canvas.height);
    gradient.addColorStop(0, '#3a3a5a');
    gradient.addColorStop(1, '#2a2a4a');
    
    ctx.fillStyle = gradient;
    ctx.fillRect(0, substrateY, canvas.width, canvas.height - substrateY);

    ctx.strokeStyle = '#5a5a8a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, substrateY);
    ctx.lineTo(canvas.width, substrateY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(100, 100, 150, 0.3)';
    ctx.lineWidth = 1;
    for (let i = 0; i < canvas.width; i += 30) {
        ctx.beginPath();
        ctx.moveTo(i, substrateY + 20);
        ctx.lineTo(i + 15, substrateY + 50);
        ctx.stroke();
    }

    ctx.fillStyle = '#8a8aaa';
    ctx.font = '12px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('基板', 20, substrateY + 30);
}

function drawDroplet(droplet) {
    if (!droplet) return;

    ctx.save();
    ctx.scale(SCALE, SCALE);

    const offsetX = CENTER_X / SCALE;
    const offsetY = 0;

    if (droplet.impacted) {
        const profile = droplet.getProfilePoints();
        
        const gradient = ctx.createRadialGradient(
            offsetX, droplet.y, 0,
            offsetX, droplet.y, droplet.radius
        );
        gradient.addColorStop(0, 'rgba(0, 180, 255, 0.9)');
        gradient.addColorStop(0.5, 'rgba(0, 140, 220, 0.8)');
        gradient.addColorStop(1, 'rgba(0, 100, 180, 0.7)');

        ctx.beginPath();
        ctx.moveTo(profile[0].x + offsetX - droplet.x, profile[0].y);
        for (let i = 1; i < profile.length; i++) {
            ctx.lineTo(profile[i].x + offsetX - droplet.x, profile[i].y);
        }
        ctx.lineTo(offsetX + droplet.radius, SUBSTRATE_Y / SCALE);
        ctx.lineTo(offsetX - droplet.radius, SUBSTRATE_Y / SCALE);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();

        ctx.strokeStyle = 'rgba(100, 200, 255, 0.8)';
        ctx.lineWidth = 0.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(
            offsetX - droplet.radius * 0.3,
            droplet.y - droplet.height * 0.2,
            droplet.radius * 0.2,
            droplet.height * 0.15,
            -0.3, 0, Math.PI * 2
        );
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.fill();

        drawContactAngleIndicator(offsetX, droplet);

    } else {
        const defY = droplet.radius * (1 + droplet.deformation * 0.3);
        const defX = droplet.radius * (1 - droplet.deformation * 0.2);
        
        const gradient = ctx.createRadialGradient(
            offsetX, droplet.y, 0,
            offsetX, droplet.y, droplet.radius
        );
        gradient.addColorStop(0, 'rgba(0, 200, 255, 0.95)');
        gradient.addColorStop(0.7, 'rgba(0, 150, 220, 0.9)');
        gradient.addColorStop(1, 'rgba(0, 100, 180, 0.8)');

        ctx.beginPath();
        ctx.ellipse(offsetX, droplet.y, defX, defY, 0, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(
            offsetX - droplet.radius * 0.3,
            droplet.y - droplet.radius * 0.3,
            droplet.radius * 0.3,
            0, Math.PI * 2
        );
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.fill();
    }

    drawSatelliteDroplets(offsetX);
    ctx.restore();
}

function drawContactAngleIndicator(centerX, droplet) {
    const theta = droplet.contactAngleModel.getEffectiveAngle();
    const r = droplet.radius;
    const substrateY = SUBSTRATE_Y / SCALE;

    const indicatorLength = r * 0.3;
    const tipX = centerX + r;
    
    ctx.strokeStyle = droplet.isContactLinePinned() ? '#ff6b6b' : '#ffcc00';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([2, 2]);
    
    ctx.beginPath();
    ctx.moveTo(tipX, substrateY);
    ctx.lineTo(tipX + indicatorLength, substrateY);
    ctx.stroke();
    
    const angleEndX = tipX + Math.cos(Math.PI - theta) * indicatorLength;
    const angleEndY = substrateY - Math.sin(Math.PI - theta) * indicatorLength;
    
    ctx.beginPath();
    ctx.moveTo(tipX, substrateY);
    ctx.lineTo(angleEndX, angleEndY);
    ctx.stroke();
    
    ctx.setLineDash([]);
    
    ctx.beginPath();
    ctx.arc(tipX, substrateY, indicatorLength * 0.4, Math.PI - theta, Math.PI, false);
    ctx.stroke();
    
    ctx.fillStyle = droplet.isContactLinePinned() ? '#ff6b6b' : '#ffcc00';
    ctx.font = '8px Arial';
    ctx.textAlign = 'left';
    ctx.fillText(`${(theta * 180 / Math.PI).toFixed(1)}°`, tipX + 5, substrateY - 10);
    
    if (droplet.isContactLinePinned()) {
        ctx.fillText('(钉扎)', tipX + 5, substrateY - 20);
    }
}

function drawSatelliteDroplets(offsetX) {
    if (!droplet) return;
    
    const satellites = droplet.getSatelliteDroplets();
    satellites.forEach(sat => {
        const alpha = Math.min(1, sat.life);
        const oscRadius = sat.radius * (1 + 0.1 * Math.sin(sat.oscillationPhase));
        
        const gradient = ctx.createRadialGradient(
            offsetX + sat.x - droplet.x, sat.y, 0,
            offsetX + sat.x - droplet.x, sat.y, oscRadius
        );
        gradient.addColorStop(0, `rgba(0, 200, 255, ${alpha * 0.9})`);
        gradient.addColorStop(1, `rgba(0, 150, 220, ${alpha * 0.7})`);

        ctx.beginPath();
        ctx.arc(offsetX + sat.x - droplet.x, sat.y, oscRadius, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();
        
        ctx.fillStyle = `rgba(150, 100, 255, ${alpha * 0.8})`;
        ctx.font = '6px Arial';
        ctx.textAlign = 'center';
        if (sat.type) {
            const typeLabel = sat.type === 'rt' ? 'RT' : sat.type === 'bag' ? 'BAG' : 'JET';
            ctx.fillText(typeLabel, offsetX + sat.x - droplet.x, sat.y + oscRadius + 5);
        }
    });
}

function drawScale() {
    ctx.fillStyle = '#6a6a9a';
    ctx.font = '11px Arial';
    ctx.textAlign = 'center';

    const scaleStartX = 750;
    const scaleY = 550;
    const scaleLength = 100;

    ctx.strokeStyle = '#6a6a9a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(scaleStartX, scaleY);
    ctx.lineTo(scaleStartX + scaleLength, scaleY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(scaleStartX, scaleY - 5);
    ctx.lineTo(scaleStartX, scaleY + 5);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(scaleStartX + scaleLength, scaleY - 5);
    ctx.lineTo(scaleStartX + scaleLength, scaleY + 5);
    ctx.stroke();

    const realLength = (scaleLength / SCALE).toFixed(0);
    ctx.fillText(`${realLength} μm`, scaleStartX + scaleLength / 2, scaleY + 20);
}

function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    drawSubstrate();
    drawNozzle();
    drawDroplet(droplet);
    drawScale();

    if (droplet && droplet.impacted) {
        drawMeasurementLines();
    }
}

function drawMeasurementLines() {
    if (!droplet) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 200, 100, 0.6)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1;

    const diameter = droplet.spreadDiameter * SCALE;
    const startX = CENTER_X - diameter / 2;
    const endX = CENTER_X + diameter / 2;
    const measureY = SUBSTRATE_Y + 30;

    ctx.beginPath();
    ctx.moveTo(startX, SUBSTRATE_Y - 5);
    ctx.lineTo(startX, measureY + 20);
    ctx.moveTo(endX, SUBSTRATE_Y - 5);
    ctx.lineTo(endX, measureY + 20);
    ctx.stroke();

    ctx.beginPath();
    ctx.setLineDash([]);
    ctx.moveTo(startX, measureY);
    ctx.lineTo(endX, measureY);
    ctx.stroke();

    ctx.fillStyle = '#ffcc66';
    ctx.font = '11px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(`D = ${(droplet.spreadDiameter).toFixed(1)} μm`, CENTER_X, measureY - 5);

    ctx.restore();
}

function updateStats() {
    document.getElementById('timeDisplay').textContent = (simulationState.time * 1e6).toFixed(2) + ' μs';
    
    if (droplet) {
        document.getElementById('diameterDisplay').textContent = (droplet.spreadDiameter).toFixed(2) + ' μm';
        document.getElementById('heightDisplay').textContent = (droplet.height).toFixed(2) + ' μm';
        
        const satellites = droplet.getSatelliteDroplets();
        document.getElementById('satelliteDisplay').textContent = 
            satellites.length > 0 ? `有 (${satellites.length})` : '无';
        
        document.getElementById('reDisplay').textContent = droplet.re.toFixed(0);
        document.getElementById('weDisplay').textContent = droplet.we.toFixed(1);
    }
}

let lastTime = 0;
function animate(currentTime) {
    if (!lastTime) lastTime = currentTime;
    const deltaTime = (currentTime - lastTime) / 1000;
    lastTime = currentTime;

    if (simulationState.running && droplet) {
        const dt = Math.min(deltaTime, 0.016);
        simulationState.time += dt;
        
        droplet.update(dt, SUBSTRATE_Y / SCALE);
        
        if (Math.random() < 0.05) {
            saveSnapshot();
        }
    }

    draw();
    updateStats();

    requestAnimationFrame(animate);
}

function startSimulation() {
    simulationState.running = true;
    simulationState.time = 0;
    simulationState.snapshots = [];
    
    droplet = new MultiphaseDroplet({
        velocity: params.velocity,
        contactAngle: params.contactAngle,
        volume: params.volume,
        tension: params.tension,
        viscosity: params.viscosity
    });

    document.getElementById('startBtn').textContent = '⏸ 暂停';
}

function pauseSimulation() {
    simulationState.running = false;
    document.getElementById('startBtn').textContent = '▶ 继续';
}

function resetSimulation() {
    simulationState.running = false;
    simulationState.time = 0;
    simulationState.paramsId = null;
    simulationState.snapshots = [];
    droplet = null;
    document.getElementById('startBtn').textContent = '▶ 开始模拟';
}

async function saveParams() {
    try {
        const response = await fetch('http://localhost:3000/api/params', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                droplet_velocity: params.velocity,
                contact_angle: params.contactAngle,
                droplet_volume: params.volume,
                surface_tension: params.tension,
                viscosity: params.viscosity
            })
        });
        
        const result = await response.json();
        if (result.success) {
            simulationState.paramsId = result.id;
            alert('参数已保存！');
            loadHistory();
        }
    } catch (error) {
        console.error('保存参数失败:', error);
    }
}

async function saveSnapshot() {
    if (!simulationState.paramsId || !droplet) return;

    try {
        const satellites = droplet.getSatelliteDroplets();
        const snapshotData = {
            droplet_x: droplet.x,
            droplet_y: droplet.y,
            radius: droplet.radius,
            height: droplet.height,
            phase: droplet.phase,
            contact_angle: droplet.getCurrentContactAngle(),
            advancing_angle: droplet.getCurrentAdvancingAngle(),
            receding_angle: droplet.getCurrentRecedingAngle(),
            is_pinned: droplet.isContactLinePinned(),
            satellites: satellites.map(s => ({
                x: s.x, y: s.y, radius: s.radius, life: s.life, type: s.type
            }))
        };

        const equilibriumR = droplet.calculateEquilibriumRadius(
            droplet.contactAngleModel.getEffectiveAngle()
        );
        
        await fetch('http://localhost:3000/api/snapshot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                params_id: simulationState.paramsId,
                time: simulationState.time,
                spread_diameter: droplet.spreadDiameter,
                droplet_height: droplet.height,
                has_satellite: satellites.length > 0,
                spread_factor: droplet.spreadFactor,
                max_spread_diameter: droplet.maxSpreadDiameter,
                equilibrium_diameter: equilibriumR * 2,
                dynamic_contact_angle: droplet.getCurrentContactAngle(),
                weber_number: droplet.we,
                reynolds_number: droplet.re,
                satellite_count: satellites.length,
                snapshot_data: snapshotData
            })
        });
    } catch (error) {
        console.error('保存快照失败:', error);
    }
}

async function loadHistory() {
    try {
        const response = await fetch('http://localhost:3000/api/params');
        const result = await response.json();
        
        if (result.success) {
            const historyList = document.getElementById('historyList');
            historyList.innerHTML = '';
            
            result.data.forEach(item => {
                const div = document.createElement('div');
                div.className = 'history-item';
                div.innerHTML = `
                    <div class="history-item-header">
                        <span>#${item.id}</span>
                        <span>${new Date(item.created_at).toLocaleString()}</span>
                    </div>
                    <div class="history-item-params">
                        V:${item.droplet_velocity}m/s | θ:${item.contact_angle}° | Vol:${item.droplet_volume}pL
                    </div>
                `;
                div.onclick = () => loadParams(item);
                
                const deleteBtn = document.createElement('button');
                deleteBtn.className = 'delete-btn';
                deleteBtn.textContent = '删除';
                deleteBtn.onclick = (e) => {
                    e.stopPropagation();
                    deleteParams(item.id);
                };
                div.querySelector('.history-item-header').appendChild(deleteBtn);
                
                historyList.appendChild(div);
            });
        }
    } catch (error) {
        console.error('加载历史失败:', error);
    }
}

function loadParams(item) {
    params.velocity = item.droplet_velocity;
    params.contactAngle = item.contact_angle;
    params.volume = item.droplet_volume;
    params.tension = item.surface_tension;
    params.viscosity = item.viscosity;

    document.getElementById('velocity').value = params.velocity;
    document.getElementById('contactAngle').value = params.contactAngle;
    document.getElementById('volume').value = params.volume;
    document.getElementById('tension').value = params.tension;
    document.getElementById('viscosity').value = params.viscosity;

    updateParamDisplays();
    resetSimulation();
}

async function deleteParams(id) {
    if (!confirm('确定删除此记录吗？')) return;
    
    try {
        await fetch(`http://localhost:3000/api/params/${id}`, { method: 'DELETE' });
        loadHistory();
    } catch (error) {
        console.error('删除失败:', error);
    }
}

function updateParamDisplays() {
    document.getElementById('velocityValue').textContent = params.velocity + ' m/s';
    document.getElementById('contactAngleValue').textContent = params.contactAngle + '°';
    document.getElementById('volumeValue').textContent = params.volume + ' pL';
    document.getElementById('tensionValue').textContent = params.tension + ' mN/m';
    document.getElementById('viscosityValue').textContent = params.viscosity + ' mPa·s';
}

function setupEventListeners() {
    document.getElementById('velocity').addEventListener('input', (e) => {
        params.velocity = parseFloat(e.target.value);
        updateParamDisplays();
    });

    document.getElementById('contactAngle').addEventListener('input', (e) => {
        params.contactAngle = parseFloat(e.target.value);
        updateParamDisplays();
    });

    document.getElementById('volume').addEventListener('input', (e) => {
        params.volume = parseFloat(e.target.value);
        updateParamDisplays();
    });

    document.getElementById('tension').addEventListener('input', (e) => {
        params.tension = parseFloat(e.target.value);
        updateParamDisplays();
    });

    document.getElementById('viscosity').addEventListener('input', (e) => {
        params.viscosity = parseFloat(e.target.value);
        updateParamDisplays();
    });

    document.getElementById('startBtn').addEventListener('click', () => {
        if (simulationState.running) {
            pauseSimulation();
        } else {
            startSimulation();
        }
    });

    document.getElementById('resetBtn').addEventListener('click', resetSimulation);
    document.getElementById('saveBtn').addEventListener('click', saveParams);
    document.getElementById('snapshotBtn').addEventListener('click', () => {
        if (!simulationState.paramsId) {
            saveParams().then(() => takeSnapshot());
        } else {
            takeSnapshot();
        }
    });

    setupHSCameraListeners();
    setupStatsListeners();
    setupOptimizationListeners();
}

let hsCamera = {
    frames: [],
    currentFrame: 0,
    isPlaying: false,
    isRecording: false,
    fps: 30,
    frameInterval: null,
    playInterval: null
};

function setupHSCameraListeners() {
    document.getElementById('hsPrevBtn').addEventListener('click', () => {
        if (hsCamera.currentFrame > 0) {
            hsCamera.currentFrame--;
            displayHSFrame();
        }
    });

    document.getElementById('hsPlayBtn').addEventListener('click', toggleHSPlay);
    document.getElementById('hsNextBtn').addEventListener('click', () => {
        if (hsCamera.currentFrame < hsCamera.frames.length - 1) {
            hsCamera.currentFrame++;
            displayHSFrame();
        }
    });

    document.getElementById('hsRecordBtn').addEventListener('click', toggleHSRecord);
    document.getElementById('hsExportBtn').addEventListener('click', exportHSFrames);
    document.getElementById('hsClearBtn').addEventListener('click', clearHSFrames);

    document.getElementById('hsFpsSelect').addEventListener('change', (e) => {
        hsCamera.fps = parseInt(e.target.value);
    });
}

function captureHSFrame() {
    if (!hsCamera.isRecording || !droplet) return;

    const satellites = droplet.getSatelliteDroplets();
    const frame = {
        time: simulationState.time,
        droplet: {
            x: droplet.x,
            y: droplet.y,
            radius: droplet.radius,
            height: droplet.height,
            spreadDiameter: droplet.spreadDiameter,
            phase: droplet.phase,
            impacted: droplet.impacted,
            contactAngle: droplet.getCurrentContactAngle(),
            advancingAngle: droplet.getCurrentAdvancingAngle(),
            recedingAngle: droplet.getCurrentRecedingAngle(),
            isPinned: droplet.isContactLinePinned(),
            re: droplet.re,
            we: droplet.we
        },
        satellites: satellites.map(s => ({
            x: s.x,
            y: s.y,
            radius: s.radius,
            life: s.life,
            type: s.type,
            vx: s.vx,
            vy: s.vy
        }))
    };

    hsCamera.frames.push(frame);
    updateHSTimeline();
}

function displayHSFrame() {
    if (hsCamera.frames.length === 0) return;

    const frame = hsCamera.frames[hsCamera.currentFrame];
    if (!frame) return;

    document.getElementById('hsFrameDisplay').textContent = 
        `帧: ${String(hsCamera.currentFrame + 1).padStart(3, '0')}/${String(hsCamera.frames.length).padStart(3, '0')} | t = ${(frame.time * 1e6).toFixed(2)} μs`;

    const progress = (hsCamera.currentFrame / (hsCamera.frames.length - 1)) * 100;
    document.getElementById('hsProgress').style.width = progress + '%';

    simulationState.time = frame.time;
    if (droplet) {
        droplet.x = frame.droplet.x;
        droplet.y = frame.droplet.y;
        droplet.radius = frame.droplet.radius;
        droplet.height = frame.droplet.height;
        droplet.spreadDiameter = frame.droplet.spreadDiameter;
        droplet.phase = frame.droplet.phase;
        droplet.impacted = frame.droplet.impacted;
    }
}

function toggleHSPlay() {
    hsCamera.isPlaying = !hsCamera.isPlaying;
    const btn = document.getElementById('hsPlayBtn');
    
    if (hsCamera.isPlaying) {
        btn.textContent = '⏸ 暂停';
        btn.classList.add('active');
        const interval = 1000 / hsCamera.fps;
        hsCamera.playInterval = setInterval(() => {
            if (hsCamera.currentFrame < hsCamera.frames.length - 1) {
                hsCamera.currentFrame++;
                displayHSFrame();
            } else {
                hsCamera.currentFrame = 0;
            }
        }, interval);
    } else {
        btn.textContent = '▶ 播放';
        btn.classList.remove('active');
        clearInterval(hsCamera.playInterval);
    }
}

function toggleHSRecord() {
    hsCamera.isRecording = !hsCamera.isRecording;
    const btn = document.getElementById('hsRecordBtn');
    
    if (hsCamera.isRecording) {
        btn.textContent = '⏹ 停止';
        btn.classList.add('active');
        if (!simulationState.running) {
            startSimulation();
        }
        const interval = 1000 / hsCamera.fps;
        hsCamera.frameInterval = setInterval(captureHSFrame, interval);
    } else {
        btn.textContent = '⏺ 录制';
        btn.classList.remove('active');
        clearInterval(hsCamera.frameInterval);
    }
}

function exportHSFrames() {
    if (hsCamera.frames.length === 0) {
        alert('没有可导出的帧数据');
        return;
    }

    const data = {
        exportTime: new Date().toISOString(),
        fps: hsCamera.fps,
        totalFrames: hsCamera.frames.length,
        frames: hsCamera.frames
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hs_camera_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function clearHSFrames() {
    if (confirm('确定清除所有录制的帧吗？')) {
        hsCamera.frames = [];
        hsCamera.currentFrame = 0;
        updateHSTimeline();
        document.getElementById('hsFrameDisplay').textContent = '帧: 000/000 | t = 0.00 μs';
    }
}

function updateHSTimeline() {
    const count = hsCamera.frames.length;
    if (count > 0) {
        const progress = (hsCamera.currentFrame / (count - 1)) * 100;
        document.getElementById('hsProgress').style.width = progress + '%';
    } else {
        document.getElementById('hsProgress').style.width = '0%';
    }
}

async function takeSnapshot() {
    await saveSnapshot();
    alert('快照已保存！');
}

let dropletStats = {
    history: [],
    diameters: [],
    heights: [],
    spreadFactors: [],
    chart: null
};

function setupStatsListeners() {
    dropletStats.chart = document.getElementById('statsChart');
    dropletStats.chart.width = dropletStats.chart.parentElement.clientWidth;
    dropletStats.chart.height = 100;
}

function updateDropletStats() {
    if (!droplet || !droplet.impacted) return;

    dropletStats.diameters.push(droplet.spreadDiameter);
    dropletStats.heights.push(droplet.height);
    dropletStats.spreadFactors.push(droplet.spreadFactor || 0);

    if (dropletStats.diameters.length > 100) {
        dropletStats.diameters.shift();
        dropletStats.heights.shift();
        dropletStats.spreadFactors.shift();
    }

    const avgDiameter = calculateAverage(dropletStats.diameters);
    const maxDiameter = Math.max(...dropletStats.diameters);
    const stdDiameter = calculateStdDev(dropletStats.diameters);
    const cv = (stdDiameter / avgDiameter * 100) || 0;

    document.getElementById('avgDiameter').textContent = avgDiameter.toFixed(2) + ' μm';
    document.getElementById('maxDiameter').textContent = maxDiameter.toFixed(2) + ' μm';
    document.getElementById('cvValue').textContent = cv.toFixed(1) + '%';
    document.getElementById('spreadFactor').textContent = (droplet.spreadFactor || 0).toFixed(2);

    drawStatsChart();
}

function calculateAverage(arr) {
    if (arr.length === 0) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function calculateStdDev(arr) {
    if (arr.length === 0) return 0;
    const avg = calculateAverage(arr);
    const squaredDiffs = arr.map(x => Math.pow(x - avg, 2));
    return Math.sqrt(squaredDiffs.reduce((a, b) => a + b, 0) / arr.length);
}

function drawStatsChart() {
    const ctx = dropletStats.chart.getContext('2d');
    const width = dropletStats.chart.width;
    const height = dropletStats.chart.height;
    
    ctx.clearRect(0, 0, width, height);

    if (dropletStats.diameters.length < 2) return;

    const maxVal = Math.max(...dropletStats.diameters) * 1.1;
    const minVal = Math.min(...dropletStats.diameters) * 0.9;
    const range = maxVal - minVal;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
        const y = (height / 4) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
    }

    ctx.strokeStyle = '#00d4ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    
    dropletStats.diameters.forEach((val, i) => {
        const x = (i / (dropletStats.diameters.length - 1)) * width;
        const y = height - ((val - minVal) / range) * height;
        
        if (i === 0) {
            ctx.moveTo(x, y);
        } else {
            ctx.lineTo(x, y);
        }
    });
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 212, 255, 0.1)';
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#a0a0c0';
    ctx.font = '10px Arial';
    ctx.fillText(maxVal.toFixed(0), 5, 12);
    ctx.fillText(minVal.toFixed(0), 5, height - 5);
}

let optimizationState = {
    taskId: null,
    isRunning: false,
    currentIteration: 0,
    maxIterations: 20
};

function setupOptimizationListeners() {
    document.getElementById('optStartBtn').addEventListener('click', startOptimization);
    document.getElementById('optStopBtn').addEventListener('click', stopOptimization);
}

async function startOptimization() {
    if (optimizationState.isRunning) return;

    try {
        const response = await fetch('/api/optimization/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                maxIterations: optimizationState.maxIterations,
                exploration: 2.0
            })
        });

        const result = await response.json();
        if (result.success) {
            optimizationState.taskId = result.taskId;
            optimizationState.isRunning = true;
            optimizationState.currentIteration = 0;

            document.getElementById('optStatus').textContent = '运行中';
            document.getElementById('optIteration').textContent = `0/${optimizationState.maxIterations}`;

            if (result.suggestion) {
                applyOptimizedParams(result.suggestion);
                await runOptimizationIteration(result.suggestion);
            }
        }
    } catch (error) {
        console.error('优化启动失败:', error);
        alert('优化启动失败: ' + error.message);
    }
}

async function runOptimizationIteration(suggestedParams) {
    if (!optimizationState.isRunning) return;

    await saveParams();

    simulationState.running = true;
    simulationState.time = 0;
    droplet = new MultiphaseDroplet({
        velocity: suggestedParams.velocity,
        contactAngle: suggestedParams.contactAngle,
        volume: suggestedParams.volume,
        tension: suggestedParams.tension,
        viscosity: suggestedParams.viscosity
    });

    await new Promise(resolve => {
        const checkImpact = setInterval(() => {
            if (droplet.impacted || simulationState.time > 0.01) {
                clearInterval(checkImpact);
                resolve();
            }
        }, 100);
    });

    let simulationTime = 0;
    await new Promise(resolve => {
        const simInterval = setInterval(() => {
            if (simulationTime > 0.005 || !simulationState.running) {
                clearInterval(simInterval);
                resolve();
            }
            simulationTime += 0.0001;
            droplet.update(0.0001, SUBSTRATE_Y / SCALE);
        }, 1);
    });

    const result = {
        spread_diameter: droplet.spreadDiameter,
        max_spread_diameter: droplet.maxSpreadDiameter,
        droplet_height: droplet.height,
        satellite_count: droplet.getSatelliteDroplets().length,
        spread_factor: droplet.spreadFactor
    };

    try {
        const response = await fetch('/api/optimization/evaluate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                taskId: optimizationState.taskId,
                params: suggestedParams,
                result: result
            })
        });

        const evalResult = await response.json();
        
        if (evalResult.success) {
            optimizationState.currentIteration++;
            document.getElementById('optIteration').textContent = 
                `${optimizationState.currentIteration}/${optimizationState.maxIterations}`;
            
            if (evalResult.currentBest) {
                document.getElementById('optBestScore').textContent = 
                    evalResult.currentBest.score.toFixed(3);
                document.getElementById('optBestVel').textContent = 
                    evalResult.currentBest.params.velocity.toFixed(1) + ' m/s';
                document.getElementById('optBestCA').textContent = 
                    evalResult.currentBest.params.contactAngle.toFixed(1) + '°';
            }

            if (evalResult.acquisition !== undefined) {
                document.getElementById('optAcquisition').textContent = 
                    evalResult.acquisition.toFixed(3);
            }

            if (evalResult.status === 'completed') {
                optimizationState.isRunning = false;
                document.getElementById('optStatus').textContent = '已完成';
                alert('优化完成！最佳参数已找到。');
            } else if (evalResult.nextParams) {
                setTimeout(() => runOptimizationIteration(evalResult.nextParams), 500);
            }
        }
    } catch (error) {
        console.error('优化评估失败:', error);
        stopOptimization();
    }
}

function applyOptimizedParams(optimizedParams) {
    params.velocity = optimizedParams.velocity;
    params.contactAngle = optimizedParams.contactAngle;
    params.volume = optimizedParams.volume;
    params.tension = optimizedParams.tension;
    params.viscosity = optimizedParams.viscosity;

    document.getElementById('velocity').value = params.velocity;
    document.getElementById('contactAngle').value = params.contactAngle;
    document.getElementById('volume').value = params.volume;
    document.getElementById('tension').value = params.tension;
    document.getElementById('viscosity').value = params.viscosity;

    updateParamDisplays();
}

function stopOptimization() {
    optimizationState.isRunning = false;
    document.getElementById('optStatus').textContent = '已停止';
}

const originalAnimate = animate;
animate = function(currentTime) {
    if (!lastTime) lastTime = currentTime;
    const deltaTime = (currentTime - lastTime) / 1000;
    lastTime = currentTime;

    if (simulationState.running && droplet) {
        const dt = Math.min(deltaTime, 0.016);
        simulationState.time += dt;
        
        droplet.update(dt, SUBSTRATE_Y / SCALE);
        
        if (Math.random() < 0.05 && simulationState.paramsId) {
            saveSnapshot();
        }
    }

    draw();
    updateStats();
    updateDropletStats();

    requestAnimationFrame(animate);
};

function init() {
    setupEventListeners();
    updateParamDisplays();
    loadHistory();
    requestAnimationFrame(animate);
}

init();
