import React from "react";
import { Trash2, Edit3, Clock, Search } from "lucide-react";

const ScriptManager = ({ scripts, onEdit, onDelete, selectedId }) => {
  return (
    <div className="flex flex-col h-full bg-transparent rounded-2xl border border-[var(--border-color)] overflow-hidden">
      <div className="p-6 border-b border-[var(--border-color)]">
        <h2 className="text-xl font-bold mb-4 text-[var(--text-main)]">My Strategies</h2>
        <div className="relative group">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
          <input
            placeholder="Search scripts..."
            className="w-full bg-transparent border border-[var(--border-color)] rounded-xl py-2 pl-10 pr-4 text-sm text-[var(--text-main)] focus:outline-none focus:ring-1 focus:ring-indigo-500/50"
          />
        </div>
        
        <button 
          onClick={() => onEdit(null)}
          className="mt-4 w-full flex items-center justify-center gap-2 py-3 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-500 border border-dashed border-indigo-500/30 rounded-xl transition-all font-bold uppercase text-[10px] tracking-widest active:scale-95"
        >
          <Edit3 className="w-4 h-4" />
          New Strategy
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
        {scripts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-[var(--text-muted)] text-center px-4">
            <Clock className="w-12 h-12 mb-3 opacity-20" />
            <p className="text-sm">No scripts saved yet.</p>
            <p className="text-xs opacity-60">
              Create your first strategy in the editor.
            </p>
          </div>
        ) : (
          scripts.map((script) => (
            <div
              key={script.id}
              onClick={() => onEdit(script)}
              className={`group relative p-4 rounded-xl border transition-all cursor-pointer ${
                selectedId === script.id
                  ? "bg-indigo-500/10 border-indigo-500/30 shadow-lg shadow-indigo-500/5"
                  : "bg-transparent border-[var(--border-color)] hover:border-indigo-500/30"
              }`}
            >
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-semibold text-[var(--text-main)] truncate pr-8">
                  {script.name}
                </h3>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(script.id);
                    }}
                    className="p-1.5 hover:bg-red-500/20 rounded-lg text-red-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 text-[10px] text-[var(--text-muted)] font-medium">
                <span className="flex items-center gap-1 uppercase tracking-wider">
                  <Clock className="w-3 h-3" />
                  {new Date(script.updatedAt).toLocaleDateString()}
                </span>
                <span className="px-2 py-0.5 bg-[var(--bg-sidebar)] rounded-full text-indigo-500 uppercase tracking-tighter">
                  Pine Script
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="p-4 bg-transparent border-t border-[var(--border-color)]">
        <p className="text-[10px] text-[var(--text-muted)] text-center uppercase tracking-widest font-bold">
          {scripts.length} TOTAL SCRIPTS
        </p>
      </div>
    </div>
  );
};

export default ScriptManager;
