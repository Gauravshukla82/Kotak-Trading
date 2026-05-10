import React, { useState, useEffect } from 'react';
import axios from 'axios';
import PineEditor from './PineEditor';
import ScriptManager from './ScriptManager';
import { Layout, FlaskConical, FileCode } from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const StrategyLab = ({ selectedStock, theme }) => {
  const [scripts, setScripts] = useState([]);
  const [activeScript, setActiveScript] = useState(null);

  const fetchScripts = async () => {
    try {
      const res = await axios.get(`${API_URL}/api/scripts`);
      setScripts(res.data.data);
    } catch (e) {
      console.error('Fetch scripts failed', e);
    }
  };

  useEffect(() => {
    fetchScripts();
  }, []);

  const handleDeleteScript = async (id) => {
    if (!window.confirm('Are you sure you want to delete this script?')) return;
    try {
      await axios.delete(`${API_URL}/api/scripts/${id}`);
      fetchScripts();
      if (activeScript?.id === id) setActiveScript(null);
    } catch (e) {
      console.error('Delete failed', e);
    }
  };

  return (
    <div className="flex h-full gap-4 overflow-hidden">
      {/* Left Sidebar: Script Manager */}
      <div className="w-80 shrink-0 h-full">
        <ScriptManager 
          scripts={scripts}
          selectedId={activeScript?.id}
          onEdit={(s) => setActiveScript(s)}
          onDelete={handleDeleteScript}
          // onRun is removed as per user request
        />
      </div>

      {/* Main Area: Editor */}
      <div className="flex-1 flex flex-col gap-4 overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 px-6 py-2 bg-transparent border border-[var(--border-color)] rounded-2xl w-fit">
            <FileCode className="w-4 h-4 text-indigo-500" />
            <span className="text-xs font-bold uppercase tracking-widest text-[var(--text-main)]">
              Script Editor
            </span>
          </div>
        </div>

        <div className="flex-1 relative overflow-hidden bg-[var(--bg-card)] rounded-2xl border border-[var(--border-color)] shadow-2xl">
          <PineEditor 
            key={activeScript?.id || 'new'}
            scriptId={activeScript?.id}
            scriptName={activeScript?.name}
            initialCode={activeScript?.code}
            onSave={fetchScripts}
            // onBacktest is removed as per user request
          />
        </div>
      </div>
    </div>
  );
};

export default StrategyLab;
