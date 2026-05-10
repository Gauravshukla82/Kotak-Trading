const fs = require('fs');
const path = require('path');

class ScriptService {
  constructor() {
    this.scriptsFile = path.join(__dirname, '../../data/scripts.json');
    this.ensureDataDir();
  }

  ensureDataDir() {
    const dir = path.dirname(this.scriptsFile);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(this.scriptsFile)) {
      fs.writeFileSync(this.scriptsFile, JSON.stringify([], null, 2));
    }
  }

  getScripts() {
    try {
      const data = fs.readFileSync(this.scriptsFile, 'utf8');
      return JSON.parse(data);
    } catch (e) {
      console.error('Failed to read scripts', e);
      return [];
    }
  }

  saveScript(script) {
    const scripts = this.getScripts();
    const index = scripts.findIndex(s => s.id === script.id);
    
    if (index !== -1) {
      scripts[index] = { ...scripts[index], ...script, updatedAt: new Date().toISOString() };
    } else {
      scripts.push({
        id: Date.now().toString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...script
      });
    }

    fs.writeFileSync(this.scriptsFile, JSON.stringify(scripts, null, 2));
    return scripts;
  }

  deleteScript(id) {
    let scripts = this.getScripts();
    scripts = scripts.filter(s => s.id !== id);
    fs.writeFileSync(this.scriptsFile, JSON.stringify(scripts, null, 2));
    return scripts;
  }
}

module.exports = new ScriptService();
