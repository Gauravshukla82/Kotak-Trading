const axios = require('axios');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { getProxyAgent } = require('../utils/proxy');

class ScripMasterService {
  constructor() {
    this.cacheDir = path.join(__dirname, '../../cache/scripmaster');
    this.filePathsUrl = '/script-details/1.0/masterscrip/file-paths';
    this.files = ['nse_cm-v1.csv', 'nse_fo.csv', 'bse_cm-v1.csv', 'bse_fo.csv'];
    this.isDownloading = false;
    
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  async sync(baseUrl, token, sid, consumerKey) {
    if (this.isDownloading) return;
    this.isDownloading = true;

    try {
      const httpsAgent = getProxyAgent();
      console.log('🔄 Syncing Scrip Master from:', baseUrl);
      const res = await axios.get(`${baseUrl}${this.filePathsUrl}`, {
        httpsAgent,
        headers: {
          'Authorization': consumerKey,
          'Auth': token,
          'Sid': sid,
          'neo-fin-key': 'neotradeapi'
        }
      });

      if (res.data?.data?.filesPaths) {
        for (const url of res.data.data.filesPaths) {
          const fileName = path.basename(url);
          // Download all CSV files to ensure we have FO, BSE, etc.
          if (fileName.endsWith('.csv')) {
            const filePath = path.join(this.cacheDir, fileName);
            
            const stats = fs.existsSync(filePath) ? fs.statSync(filePath) : null;
            const isFresh = stats && new Date(stats.mtime).toDateString() === new Date().toDateString();

            if (!isFresh) {
              console.log(`📥 Downloading ${fileName}...`);
              const fileRes = await axios.get(url, { httpsAgent, responseType: 'stream' });
              const writer = fs.createWriteStream(filePath);
              fileRes.data.pipe(writer);
              await new Promise((resolve, reject) => {
                writer.on('finish', resolve);
                writer.on('error', reject);
              });
            }
          }
        }
      }
      console.log('✅ Scrip Master sync complete.');
    } catch (err) {
      console.error('❌ Scrip Master Sync Failed:', err.message);
    } finally {
      this.isDownloading = false;
    }
  }

  async search(query) {
    const results = [];
    if (!fs.existsSync(this.cacheDir)) return [];
    const files = fs.readdirSync(this.cacheDir).filter(f => f.endsWith('.csv'));
    
    const keywords = query.toUpperCase().split(/\s+/).filter(k => k.length > 0);
    if (keywords.length === 0) return [];

    for (const file of files) {
      const filePath = path.join(this.cacheDir, file);
      let segment = 'NSE';
      if (file.includes('nse_fo')) segment = 'NFO';
      else if (file.includes('bse_fo')) segment = 'BSE_FO';
      else if (file.includes('bse_cm')) segment = 'BSE';
      
      const fileStream = fs.createReadStream(filePath);
      const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
      });

      let lineCount = 0;
      for await (const line of rl) {
        lineCount++;
        if (lineCount === 1) continue;

        const upperLine = line.toUpperCase();
        
        // Match all keywords
        const matchesAll = keywords.every(k => upperLine.includes(k));
        if (!matchesAll) continue;

        if (upperLine.includes('MUTUAL FUND') || upperLine.includes('-MF')) continue;

        const parts = line.split(',');
        if (parts.length > 5) {
          const tradingSymbol = parts[5];
          const name = parts[12] || parts[4] || tradingSymbol;
          const token = parts[0];
          
          results.push({
            symbol: tradingSymbol,
            name: name,
            exchange: segment,
            instrumentToken: token,
            segment: segment,
            price: 0
          });
        }
        if (results.length >= 100) break; // Higher limit for search
      }
      if (results.length >= 100) break;
    }
    
    return results.sort((a, b) => {
      const aExact = a.symbol.toUpperCase() === keywords[0];
      const bExact = b.symbol.toUpperCase() === keywords[0];
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      return a.symbol.length - b.symbol.length; // Favor shorter symbols
    }).slice(0, 30);
  }
}

module.exports = new ScripMasterService();
