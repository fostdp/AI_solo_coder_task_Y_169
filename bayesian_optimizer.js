class BayesianOptimizer {
  constructor() {
    this.samples = [];
    this.bestParams = null;
    this.bestScore = -Infinity;
    this.gprData = [];
    this.iteration = 0;
    this.paramBounds = {
      velocity: { min: 1, max: 15, default: 5 },
      contactAngle: { min: 10, max: 120, default: 60 },
      volume: { min: 1, max: 50, default: 10 },
      tension: { min: 20, max: 72, default: 40 },
      viscosity: { min: 1, max: 20, default: 5 }
    };
  }

  objectiveFunction(params, result) {
    const { spread_diameter, satellite_count, max_spread_diameter } = result;
    const initialDiameter = this.calculateInitialDiameter(params.volume);
    
    const spreadFactor = spread_diameter / initialDiameter;
    const satellitePenalty = satellite_count > 3 ? (satellite_count - 3) * 0.1 : 0;
    const consistencyScore = result.spread_factor ? 1 / (1 + Math.abs(result.spread_factor - spreadFactor)) : 0.5;
    
    const score = spreadFactor * 0.4 + consistencyScore * 0.3 - satellitePenalty * 0.3;
    return Math.max(0, Math.min(1, score));
  }

  calculateInitialDiameter(volumePl) {
    const volume = volumePl * 1e-12;
    const radius = Math.pow((3 * volume) / (4 * Math.PI), 1/3);
    return radius * 2 * 1e6;
  }

  addSample(params, score) {
    this.samples.push({ params, score });
    this.gprData.push({
      x: this.normalizeParams(params),
      y: score
    });
    
    if (score > this.bestScore) {
      this.bestScore = score;
      this.bestParams = { ...params };
    }
    this.iteration++;
  }

  normalizeParams(params) {
    return [
      this.normalize(params.velocity, 'velocity'),
      this.normalize(params.contactAngle, 'contactAngle'),
      this.normalize(params.volume, 'volume'),
      this.normalize(params.tension, 'tension'),
      this.normalize(params.viscosity, 'viscosity')
    ];
  }

  normalize(value, param) {
    const bound = this.paramBounds[param];
    return (value - bound.min) / (bound.max - bound.min);
  }

  denormalize(value, param) {
    const bound = this.paramBounds[param];
    return value * (bound.max - bound.min) + bound.min;
  }

  rbfKernel(x1, x2, lengthScale = 0.5, variance = 1.0) {
    let sum = 0;
    for (let i = 0; i < x1.length; i++) {
      sum += Math.pow(x1[i] - x2[i], 2);
    }
    return variance * Math.exp(-sum / (2 * Math.pow(lengthScale, 2)));
  }

  gaussianProcessRegression(xTest) {
    const n = this.gprData.length;
    
    if (n === 0) {
      return { mean: 0.5, variance: 1.0 };
    }
    
    const K = [];
    for (let i = 0; i < n; i++) {
      K[i] = [];
      for (let j = 0; j < n; j++) {
        K[i][j] = this.rbfKernel(this.gprData[i].x, this.gprData[j].x);
      }
      K[i][i] += 1e-6;
    }
    
    const K_inv = this.invertMatrix(K);
    const K_s = [];
    for (let i = 0; i < n; i++) {
      K_s[i] = this.rbfKernel(xTest, this.gprData[i].x);
    }
    
    let mean = 0;
    for (let i = 0; i < n; i++) {
      let weight = 0;
      for (let j = 0; j < n; j++) {
        weight += K_inv[i][j] * this.gprData[j].y;
      }
      mean += K_s[i] * weight;
    }
    
    const k_ss = this.rbfKernel(xTest, xTest) + 1e-6;
    let variance = k_ss;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        variance -= K_s[i] * K_inv[i][j] * K_s[j];
      }
    }
    
    return { 
      mean: Math.max(0, Math.min(1, mean)), 
      variance: Math.max(0.001, variance) 
    };
  }

  invertMatrix(matrix) {
    const n = matrix.length;
    const augmented = [];
    
    for (let i = 0; i < n; i++) {
      augmented[i] = [...matrix[i]];
      for (let j = 0; j < n; j++) {
        augmented[i].push(i === j ? 1 : 0);
      }
    }
    
    for (let i = 0; i < n; i++) {
      let maxRow = i;
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(augmented[j][i]) > Math.abs(augmented[maxRow][i])) {
          maxRow = j;
        }
      }
      [augmented[i], augmented[maxRow]] = [augmented[maxRow], augmented[i]];
      
      const pivot = augmented[i][i];
      if (Math.abs(pivot) < 1e-10) {
        for (let j = 0; j < n; j++) {
          for (let k = 0; k < 2 * n; k++) {
            augmented[j][k] += Math.random() * 1e-8;
          }
        }
        continue;
      }
      
      for (let j = 0; j < 2 * n; j++) {
        augmented[i][j] /= pivot;
      }
      
      for (let j = 0; j < n; j++) {
        if (j !== i) {
          const factor = augmented[j][i];
          for (let k = 0; k < 2 * n; k++) {
            augmented[j][k] -= factor * augmented[i][k];
          }
        }
      }
    }
    
    const result = [];
    for (let i = 0; i < n; i++) {
      result[i] = [];
      for (let j = n; j < 2 * n; j++) {
        result[i].push(augmented[i][j]);
      }
    }
    return result;
  }

  acquisitionFunction(mean, variance, exploration = 2.0) {
    return mean + exploration * Math.sqrt(variance);
  }

  suggestNextParams(exploration = 2.0) {
    let bestScore = -Infinity;
    let bestParams = null;
    
    const numSamples = 1000;
    
    for (let i = 0; i < numSamples; i++) {
      const xTest = [
        Math.random(),
        Math.random(),
        Math.random(),
        Math.random(),
        Math.random()
      ];
      
      const { mean, variance } = this.gaussianProcessRegression(xTest);
      const score = this.acquisitionFunction(mean, variance, exploration);
      
      if (score > bestScore) {
        bestScore = score;
        bestParams = {
          velocity: this.denormalize(xTest[0], 'velocity'),
          contactAngle: this.denormalize(xTest[1], 'contactAngle'),
          volume: this.denormalize(xTest[2], 'volume'),
          tension: this.denormalize(xTest[3], 'tension'),
          viscosity: this.denormalize(xTest[4], 'viscosity')
        };
      }
    }
    
    return { params: bestParams, acquisition: bestScore };
  }

  getOptimizationHistory() {
    return {
      iteration: this.iteration,
      bestScore: this.bestScore,
      bestParams: this.bestParams,
      samples: this.samples.slice(-20)
    };
  }

  reset() {
    this.samples = [];
    this.bestParams = null;
    this.bestScore = -Infinity;
    this.gprData = [];
    this.iteration = 0;
  }
}

module.exports = BayesianOptimizer;
