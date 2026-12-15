/**
 * 求索 · DSH Study（dsh-study-workbench）Client 面板
 * 严格与旧版 study-dashboard 隔离：NS=study-workbench / PANEL_ID=study-workbench / CSS 前缀 zw-
 */
window.__ModuleLoader__.load({
  id: 'dsh-study-workbench',
  factory(require) {
    const React = require('react')
    const { useState, useEffect, useRef, useCallback } = React
    const h = React.createElement

    const NS = 'study-workbench'
    const PANEL_ID = 'study-workbench'
    const API = '/api/study-workbench'
    const POMODORO_SEC = 25 * 60

    const zh = {
      panel: '求索学习',
      title: '求索 · DSH Study',
      tabToday: '今日驾驶舱',
      tabCards: '记忆卡片',
      tabMistakes: '错题本',
      tabQuiz: '模拟测验',
      tabKb: '学习资料',
      tabPlan: '复盘与配置',
      refresh: '刷新',
    }
    const en = {
      panel: 'Study',
      title: 'Study Workbench',
      tabToday: 'Today',
      tabCards: 'Cards',
      tabMistakes: 'Mistakes',
      tabQuiz: 'Mock Exam',
      tabKb: 'Knowledge Base',
      tabPlan: 'Analytics & Config',
      refresh: 'Refresh',
    }

    let say = (k) => zh[k] || k
    const T = (k) => {
      try {
        const v = say(k)
        return v && v !== k ? v : zh[k] || k
      } catch {
        return zh[k] || k
      }
    }

    function injectCss() {
      if (document.querySelector('style[data-plugin-css="study-workbench/panel.css"]')) return
      const style = document.createElement('style')
      style.setAttribute('data-plugin-css', 'study-workbench/panel.css')
      style.textContent = `
        .zw-page, .zw-dock-wrap, .zw-toast {
          --zw-accent: #0A84FF;
          --zw-accent-hover: #409CFF;
          --zw-accent-soft: rgba(10, 132, 255, 0.16);
          --zw-accent-ring: rgba(10, 132, 255, 0.34);
          --zw-green: #30D158;
          --zw-green-soft: rgba(48, 209, 88, 0.16);
          --zw-orange: #FF9F0A;
          --zw-orange-soft: rgba(255, 159, 10, 0.18);
          --zw-red: #FF453A;
          --zw-red-soft: rgba(255, 69, 58, 0.16);
          --zw-surface-card: var(--dsw-alias-bg-layer-1, rgba(120, 120, 128, 0.08));
          --zw-surface-elevated: var(--dsw-alias-bg-layer-2, rgba(120, 120, 128, 0.14));
          --zw-hairline: var(--dsw-alias-border-l2, rgba(120, 120, 128, 0.2));
          --zw-border: var(--dsw-alias-border-l1, rgba(120, 120, 128, 0.3));
          --zw-label: var(--dsw-alias-label-primary, inherit);
          --zw-label-2: var(--dsw-alias-label-secondary, rgba(142, 142, 147, 0.92));
          --zw-shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.14);
          --zw-shadow-sm: 0 3px 10px rgba(0, 0, 0, 0.18), inset 0 0.5px 0 rgba(255, 255, 255, 0.06);
          --zw-shadow-lg: 0 14px 36px rgba(0, 0, 0, 0.35), inset 0 0.5px 0 rgba(255, 255, 255, 0.08);
          --zw-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
        }
        @media (prefers-color-scheme: light) {
          .zw-page, .zw-dock-wrap, .zw-toast {
            --zw-accent: #007AFF;
            --zw-accent-hover: #0066D6;
            --zw-accent-soft: rgba(0, 122, 255, 0.12);
            --zw-accent-ring: rgba(0, 122, 255, 0.28);
            --zw-green: #248A3D;
            --zw-green-soft: rgba(52, 199, 89, 0.15);
            --zw-orange: #C96A00;
            --zw-orange-soft: rgba(255, 149, 0, 0.16);
            --zw-red: #D70015;
            --zw-red-soft: rgba(255, 59, 48, 0.14);
            --zw-shadow-xs: 0 1px 2px rgba(0, 0, 0, 0.05);
            --zw-shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.07), 0 0.5px 1px rgba(0, 0, 0, 0.06);
            --zw-shadow-lg: 0 12px 32px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.08);
          }
        }
        .zw-page {
          width: 100%; height: 100%; min-height: 0; overflow-y: auto; overscroll-behavior: contain; box-sizing: border-box;
          color: var(--zw-label);
          font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "PingFang SC", "Hiragino Sans GB", "Helvetica Neue", sans-serif;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
          font-feature-settings: "cv02", "cv03", "cv04", "cv11";
        }
        .zw-root { padding: 24px 28px 80px; max-width: 980px; margin: 0 auto; box-sizing: border-box; }
        .zw-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
        .zw-title { font-size: 22px; font-weight: 600; letter-spacing: -0.022em; line-height: 1.25; margin: 0; color: var(--zw-label); }
        .zw-sub { font-size: 13px; line-height: 1.5; color: var(--zw-label-2); margin-top: 3px; font-variant-numeric: tabular-nums; }

        /* Apple Segmented Navigation Bar */
        .zw-tabs {
          display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
          padding: 4px; margin-bottom: 22px; border-radius: 12px;
          background: var(--zw-surface-card);
          border: 1px solid var(--zw-hairline);
        }
        .zw-tab {
          border: 1px solid transparent; background: transparent; color: var(--zw-label-2);
          padding: 6px 13px; border-radius: 9px; cursor: pointer;
          font-size: 13px; font-weight: 500; letter-spacing: -0.006em; line-height: 1.35;
          transition: background 0.18s var(--zw-ease), color 0.18s var(--zw-ease), box-shadow 0.18s var(--zw-ease), border-color 0.18s var(--zw-ease);
        }
        .zw-tab:hover:not(.active) { color: var(--zw-label); background: rgba(120, 120, 128, 0.08); }
        .zw-tab.active {
          background: var(--zw-surface-elevated);
          color: var(--zw-label); font-weight: 600;
          border-color: var(--zw-border);
          box-shadow: var(--zw-shadow-xs);
        }

        /* Cards & KPI Grid */
        .zw-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 16px; }
        .zw-card {
          background: var(--zw-surface-card);
          border: 1px solid var(--zw-hairline);
          border-radius: 16px; padding: 18px 20px; margin-bottom: 16px;
          box-shadow: var(--zw-shadow-xs);
          transition: border-color 0.18s var(--zw-ease);
        }
        .zw-grid > .zw-card { margin-bottom: 0; padding: 16px 18px; }
        .zw-card-title {
          font-size: 14.5px; font-weight: 600; letter-spacing: -0.012em;
          margin: 0 0 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
          color: var(--zw-label);
        }
        .zw-kpi-val { font-size: 26px; font-weight: 600; letter-spacing: -0.024em; line-height: 1.2; font-variant-numeric: tabular-nums; color: var(--zw-label); }
        .zw-kpi-label { font-size: 12px; line-height: 1.45; color: var(--zw-label-2); margin-top: 6px; font-variant-numeric: tabular-nums; }

        /* macOS Buttons */
        .zw-btn {
          border: 1px solid var(--zw-border);
          background: var(--zw-surface-elevated);
          color: var(--zw-label);
          padding: 6px 13px; border-radius: 9px; cursor: pointer;
          font-size: 13px; font-weight: 500; line-height: 1.35; letter-spacing: -0.006em;
          box-shadow: var(--zw-shadow-xs);
          transition: background 0.16s var(--zw-ease), border-color 0.16s var(--zw-ease), transform 0.12s var(--zw-ease), opacity 0.16s var(--zw-ease);
        }
        .zw-btn:hover:not(:disabled) { border-color: rgba(120, 120, 128, 0.42); filter: brightness(1.06); }
        .zw-btn:active:not(:disabled) { transform: scale(0.98); }
        .zw-btn:disabled { opacity: 0.42; cursor: not-allowed; box-shadow: none; }
        .zw-btn:focus-visible, .zw-tab:focus-visible, .zw-style-btn:focus-visible, .zw-quiz-opt:focus-visible, .zw-quiz-num:focus-visible, .zw-rate-btn:focus-visible {
          outline: none; box-shadow: 0 0 0 3px var(--zw-accent-ring);
        }
        .zw-btn-primary {
          background: var(--zw-accent); border-color: transparent; color: #fff; font-weight: 500;
          box-shadow: 0 1px 2px rgba(0, 122, 255, 0.28), inset 0 0.5px 0 rgba(255, 255, 255, 0.22);
        }
        .zw-btn-primary:hover:not(:disabled) { background: var(--zw-accent-hover); border-color: transparent; filter: none; }
        .zw-btn-warn { background: var(--zw-orange-soft); border-color: rgba(255, 159, 10, 0.38); color: var(--zw-orange); box-shadow: none; }

        /* List Rows & Task Blocks */
        .zw-block {
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          padding: 11px 14px; border-radius: 11px;
          border: 1px solid var(--zw-hairline);
          background: rgba(120, 120, 128, 0.03);
          margin-bottom: 8px; cursor: pointer; flex-wrap: wrap;
          transition: background 0.16s var(--zw-ease), border-color 0.16s var(--zw-ease), opacity 0.16s var(--zw-ease);
        }
        .zw-block:hover { background: rgba(120, 120, 128, 0.08); border-color: var(--zw-border); }
        .zw-block.done { opacity: 0.56; text-decoration: line-through; }
        .zw-block input[type="checkbox"], .zw-page input[type="checkbox"] { accent-color: var(--zw-accent); width: 15px; height: 15px; border-radius: 4px; cursor: pointer; }
        .zw-pill {
          display: inline-flex; align-items: center; gap: 4px;
          font-size: 11.5px; font-weight: 500; line-height: 1.3; padding: 3px 9px; border-radius: 999px;
          background: var(--zw-surface-elevated); color: var(--zw-label);
          font-variant-numeric: tabular-nums;
        }
        .zw-timer-clock { font-size: 40px; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; margin: 6px 0 14px; color: var(--zw-label); }
        .zw-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

        /* Inputs & Textareas */
        .zw-input, .zw-textarea {
          padding: 7px 11px; border-radius: 9px;
          border: 1px solid var(--zw-border);
          background: rgba(120, 120, 128, 0.05);
          color: var(--zw-label); font-size: 13px; line-height: 1.45; font-family: inherit;
          transition: border-color 0.16s var(--zw-ease), box-shadow 0.16s var(--zw-ease), background 0.16s var(--zw-ease);
        }
        .zw-textarea { width: 100%; box-sizing: border-box; padding: 10px 12px; resize: vertical; }
        .zw-input:focus, .zw-textarea:focus {
          outline: none; border-color: var(--zw-accent);
          box-shadow: 0 0 0 3px var(--zw-accent-ring);
          background: rgba(120, 120, 128, 0.02);
        }

        /* Glass Toast & Alerts */
        .zw-toast {
          position: fixed; right: 24px; bottom: 24px; z-index: 9999; pointer-events: none; max-width: 360px;
          padding: 11px 16px; border-radius: 13px; font-size: 13px; font-weight: 500; line-height: 1.45;
          background: rgba(28, 28, 30, 0.86); color: #f5f5f7;
          backdrop-filter: blur(18px) saturate(160%); -webkit-backdrop-filter: blur(18px) saturate(160%);
          box-shadow: var(--zw-shadow-lg); border: 1px solid rgba(255, 255, 255, 0.14);
        }
        .zw-error { padding: 14px 16px; border-radius: 12px; border: 1px solid rgba(255, 69, 58, 0.32); background: var(--zw-red-soft); color: var(--zw-red); font-size: 13px; }
        .zw-warn-box { padding: 11px 14px; border-radius: 12px; border: 1px solid rgba(255, 159, 10, 0.34); background: var(--zw-orange-soft); margin-bottom: 14px; font-size: 12.5px; line-height: 1.5; }

        /* Flashcard Surface */
        .zw-flashcard {
          border: 1px solid var(--zw-border); border-radius: 18px; padding: 26px 24px;
          background: var(--zw-surface-card); margin-bottom: 16px;
          box-shadow: var(--zw-shadow-sm);
        }
        .zw-flash-q { font-size: 19px; font-weight: 600; letter-spacing: -0.016em; line-height: 1.5; margin: 14px 0 18px; color: var(--zw-label); }
        .zw-flash-a {
          white-space: pre-wrap; line-height: 1.75; padding: 16px 18px; border-radius: 12px;
          background: var(--zw-surface-elevated); border: 1px solid var(--zw-hairline);
          margin-bottom: 18px; font-size: 14px;
        }
        .zw-rate-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
        .zw-rate-btn {
          padding: 11px 8px; border-radius: 11px; border: 1px solid var(--zw-border); cursor: pointer;
          background: var(--zw-surface-card); color: inherit;
          display: flex; flex-direction: column; align-items: center; gap: 3px;
          font-size: 13px; font-weight: 600;
          transition: background 0.16s var(--zw-ease), border-color 0.16s var(--zw-ease), transform 0.12s var(--zw-ease);
        }
        .zw-rate-btn:hover { transform: translateY(-1px); }
        .zw-rate-btn:active { transform: scale(0.98); }
        .zw-rate-sub { font-size: 11px; font-weight: 400; opacity: 0.78; font-variant-numeric: tabular-nums; }
        .zw-rate-1 { border-color: rgba(255, 69, 58, 0.38); color: var(--zw-red); background: var(--zw-red-soft); }
        .zw-rate-3 { border-color: rgba(255, 159, 10, 0.4); color: var(--zw-orange); background: var(--zw-orange-soft); }
        .zw-rate-4 { border-color: rgba(48, 209, 88, 0.38); color: var(--zw-green); background: var(--zw-green-soft); }
        .zw-rate-5 { border-color: rgba(10, 132, 255, 0.38); color: var(--zw-accent); background: var(--zw-accent-soft); }

        /* Mistakes & Reading Surfaces */
        .zw-mistake-item {
          border: 1px solid var(--zw-hairline); border-radius: 13px; padding: 14px 16px; margin-bottom: 10px;
          background: var(--zw-surface-card); transition: border-color 0.16s var(--zw-ease);
        }
        .zw-mistake-item:hover { border-color: var(--zw-border); }
        .zw-status-pending { background: var(--zw-red-soft); color: var(--zw-red); }
        .zw-status-reviewing { background: var(--zw-orange-soft); color: var(--zw-orange); }
        .zw-status-mastered { background: var(--zw-green-soft); color: var(--zw-green); }
        .zw-prompt-box {
          margin-top: 10px; padding: 12px 14px; border-radius: 11px;
          background: var(--zw-surface-elevated); border: 1px solid var(--zw-hairline);
          font-size: 12.5px; white-space: pre-wrap; line-height: 1.65; max-height: 240px; overflow: auto;
        }
        .zw-orig-q {
          margin: 8px 0 12px; padding: 11px 14px; border-left: 3px solid var(--zw-accent); border-radius: 8px;
          background: var(--zw-accent-soft); font-size: 13.5px; line-height: 1.65; white-space: pre-wrap;
        }

        /* Progress Bars & Scores */
        .zw-bar-track { width: 100%; height: 6px; border-radius: 999px; background: rgba(120, 120, 128, 0.18); overflow: hidden; margin-top: 5px; }
        .zw-bar-fill { height: 100%; border-radius: 999px; transition: width 0.3s var(--zw-ease); }
        .zw-bar-weak { background: var(--zw-red); }
        .zw-bar-mid { background: var(--zw-orange); }
        .zw-bar-good { background: var(--zw-green); }
        .zw-bar-cov { background: var(--zw-accent); }

        /* macOS Segmented Control */
        .zw-style-group {
          display: inline-flex; align-items: center; gap: 2px; padding: 3px;
          background: rgba(120, 120, 128, 0.14); border: 1px solid var(--zw-hairline); border-radius: 10px;
        }
        .zw-style-btn {
          border: none; background: transparent; color: var(--zw-label-2);
          padding: 4px 11px; border-radius: 7px; font-size: 12.5px; font-weight: 500; cursor: pointer;
          transition: background 0.16s var(--zw-ease), color 0.16s var(--zw-ease), box-shadow 0.16s var(--zw-ease);
        }
        .zw-style-btn:hover:not(.active) { color: var(--zw-label); }
        .zw-style-btn.active {
          background: var(--zw-accent); color: #fff; font-weight: 600;
          box-shadow: 0 1px 3px rgba(0, 122, 255, 0.3);
        }

        /* Weakest Topic Row */
        .zw-weak-row {
          display: flex; align-items: center; justify-content: space-between; gap: 10px;
          padding: 10px 13px; border-radius: 11px; border: 1px solid var(--zw-hairline);
          background: rgba(120, 120, 128, 0.03); margin-bottom: 8px; flex-wrap: wrap;
          transition: border-color 0.16s var(--zw-ease), background 0.16s var(--zw-ease);
        }
        .zw-weak-row:hover { border-color: var(--zw-border); background: rgba(120, 120, 128, 0.07); }
        .zw-score-weak { background: var(--zw-red-soft); color: var(--zw-red); font-weight: 600; }
        .zw-score-mid { background: var(--zw-orange-soft); color: var(--zw-orange); font-weight: 600; }
        .zw-score-good { background: var(--zw-green-soft); color: var(--zw-green); font-weight: 600; }

        /* Dock Capsule & Glass Popover */
        .zw-dock-wrap { position: relative; display: inline-flex; align-items: center; }
        .zw-dock-pill {
          display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border-radius: 999px;
          border: 1px solid var(--zw-border);
          background: var(--zw-surface-card);
          color: var(--zw-label); font-size: 12px; font-weight: 500; line-height: 1.4;
          cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums;
          transition: background 0.16s var(--zw-ease), border-color 0.16s var(--zw-ease);
        }
        .zw-dock-pill:hover { background: var(--zw-accent-soft); border-color: var(--zw-accent); }
        .zw-dock-popover {
          position: absolute; bottom: calc(100% + 10px); left: 0; z-index: 9998; width: 268px;
          padding: 14px; border-radius: 14px; border: 1px solid var(--zw-border);
          background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.92));
          backdrop-filter: blur(20px) saturate(180%); -webkit-backdrop-filter: blur(20px) saturate(180%);
          color: var(--zw-label); box-shadow: var(--zw-shadow-lg); font-size: 12.5px;
        }
        .zw-side-icon-wrap { position: relative; display: inline-flex; align-items: center; justify-content: center; }
        .zw-side-badge {
          position: absolute; top: -5px; right: -7px; min-width: 15px; height: 15px; padding: 0 4px;
          border-radius: 999px; background: var(--zw-red); color: #fff;
          font-size: 10px; font-weight: 700; line-height: 15px; text-align: center;
          box-sizing: border-box; pointer-events: none; font-variant-numeric: tabular-nums;
        }

        /* Quiz Options & Question Matrix */
        .zw-quiz-opt {
          display: flex; align-items: flex-start; gap: 10px; width: 100%; text-align: left;
          padding: 11px 14px; border-radius: 11px; border: 1px solid var(--zw-border);
          background: rgba(120, 120, 128, 0.03); color: inherit; cursor: pointer;
          font-size: 13.5px; line-height: 1.5; margin-bottom: 8px;
          transition: background 0.15s var(--zw-ease), border-color 0.15s var(--zw-ease);
        }
        .zw-quiz-opt:hover:not(.selected) { background: rgba(120, 120, 128, 0.08); }
        .zw-quiz-opt.selected { border-color: var(--zw-accent); background: var(--zw-accent-soft); font-weight: 500; }
        .zw-quiz-nav { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }
        .zw-quiz-num {
          min-width: 33px; height: 31px; border-radius: 9px; border: 1px solid var(--zw-border);
          background: transparent; color: inherit; cursor: pointer;
          font-size: 12.5px; font-weight: 600; font-variant-numeric: tabular-nums;
          transition: background 0.15s var(--zw-ease), border-color 0.15s var(--zw-ease), color 0.15s var(--zw-ease);
        }
        .zw-quiz-num:hover:not(.current) { background: rgba(120, 120, 128, 0.1); }
        .zw-quiz-num.answered { background: var(--zw-green-soft); border-color: rgba(48, 209, 88, 0.45); color: var(--zw-green); }
        .zw-quiz-num.flagged { background: var(--zw-orange-soft); border-color: rgba(255, 159, 10, 0.5); color: var(--zw-orange); }
        .zw-quiz-num.current { background: var(--zw-accent); border-color: transparent; color: #fff; box-shadow: 0 1px 3px rgba(0, 122, 255, 0.32); }
      `
      document.head.appendChild(style)
    }

    async function apiFetch(path, options = {}) {
      const res = await fetch(`${API}${path}`, {
        headers: { 'content-type': 'application/json' },
        ...options,
      })
      const payload = await res.json()
      if (!payload || payload.ok !== true) {
        const err = new Error(payload?.error?.message || `请求失败 (${res.status})`)
        err.code = payload?.error?.code || 'HTTP_ERROR'
        err.status = res.status
        throw err
      }
      return payload.data
    }

    function friendlyAiError(err, actionLabel = 'AI 调用') {
      const code = String(err?.code || '')
      const msg = String(err?.message || '未知错误')
      if (
        code === 'LLM_UNAVAILABLE' ||
        code === 'NO_MODEL' ||
        /no.*model|未配置|未登录|TRANSPORT|ECONNREFUSED|fetch failed|503/i.test(msg)
      ) {
        return `${actionLabel}暂时不可用：请先在 DSH 设置中确认已登录并选择可用模型后再试（${msg}）`
      }
      if (code === 'AI_PARSE_FAILED' || /timeout|超时/i.test(msg)) {
        return `${actionLabel}响应异常，建议精简内容后重试（${msg}）`
      }
      return `${actionLabel}失败：${msg}`
    }

    function MarkIcon(props) {
      const size = props?.size || 20
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        h('path', { d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }),
        h('path', { d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }),
        h('path', { d: 'M9 7h6' }),
        h('path', { d: 'M9 11h6' }),
        h('path', { d: 'M9 15h4' }),
      )
    }

    class WorkbenchErrorBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error }
      }
      render() {
        if (this.state.error) {
          return h(
            'div',
            { className: 'zw-page' },
            h(
              'div',
              { className: 'zw-root' },
              h(
                'div',
                { className: 'zw-error' },
                h('strong', null, '学习工作台渲染异常：'),
                String(this.state.error?.message || this.state.error),
              ),
              h('button', { className: 'zw-btn', style: { marginTop: 12 }, onClick: () => this.setState({ error: null }) }, '重新加载面板'),
            ),
          )
        }
        return this.props.children
      }
    }

    const STATUS_LABEL = { pending: '待复盘', reviewing: '重做中', mastered: '已掌握' }
    const WEEKDAY_LABELS = { '1': '周一', '2': '周二', '3': '周三', '4': '周四', '5': '周五', '6': '周六', '7': '周日' }
    const QUESTION_TYPES = ['单选', '多选', '名词解释', '简答', '论述', '作品分析', '口述回炉', '自测']

    function splitAnswerPoints(answer) {
      const lines = String(answer || '').split('\n').map((s) => s.trim()).filter(Boolean)
      return lines.length > 0 ? lines : ['（暂无答案）']
    }

    function downloadJson(data, filename) {
      const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json; charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      try {
        a.href = url
        a.download = filename
        document.body.appendChild(a)
        a.click()
      } finally {
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 10000)
      }
    }

    function ManualCopy({ text }) {
      if (!text) return null
      return h('label', { style: { display: 'block', marginBottom: 8 } },
        '自动复制失败，请手动复制下方指令',
        h('textarea', { readOnly: true, rows: 5, value: text, onFocus: (e) => e.target.select(),
          style: { width: '100%', boxSizing: 'border-box', userSelect: 'text' } }))
    }

    async function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        // fallback below
      }
      let ta
      try {
        ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        return document.execCommand('copy')
      } catch {
        return false
      } finally {
        ta?.remove()
      }
    }

    function WarningsBox({ warnings }) {
      if (!Array.isArray(warnings) || warnings.length === 0) return null
      return h(
        'details',
        { className: 'zw-warn-box' },
        h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, `数据提示 / 告警（${warnings.length} 条）`),
        h('ul', { style: { margin: '8px 0 0 18px', padding: 0 } }, warnings.map((w, i) => h('li', { key: i }, w))),
      )
    }

    function FocusTimerCard({ courses, timer, setTimer, elapsedSec, onSave, saving }) {
      const displaySec = timer.mode === 'pomodoro' ? Math.max(0, POMODORO_SEC - elapsedSec) : elapsedSec
      const mm = String(Math.floor(displaySec / 60)).padStart(2, '0')
      const ss = String(displaySec % 60).padStart(2, '0')

      function toggleRun() {
        if (timer.running) {
          const delta = timer.startedAt ? Math.floor((Date.now() - timer.startedAt) / 1000) : 0
          setTimer((t) => ({ ...t, running: false, startedAt: null, accumulatedSec: t.accumulatedSec + Math.max(0, delta) }))
        } else {
          setTimer((t) => ({ ...t, running: true, startedAt: Date.now(), autoSubmitted: false }))
        }
      }

      function switchMode(nextMode) {
        setTimer((t) => ({ ...t, mode: nextMode, running: false, startedAt: null, accumulatedSec: 0, autoSubmitted: false }))
      }

      function resetTimer() {
        setTimer((t) => ({ ...t, running: false, startedAt: null, accumulatedSec: 0, autoSubmitted: false }))
      }

      return h(
        'div',
        { className: 'zw-card' },
        h(
          'div',
          { className: 'zw-card-title' },
          h('span', null, '专注计时器（切换标签页自动保持计时）'),
          h(
            'div',
            { className: 'zw-row' },
            h('button', { className: `zw-btn ${timer.mode === 'pomodoro' ? 'zw-btn-primary' : ''}`, onClick: () => switchMode('pomodoro') }, '番茄 25 分钟'),
            h('button', { className: `zw-btn ${timer.mode === 'stopwatch' ? 'zw-btn-primary' : ''}`, onClick: () => switchMode('stopwatch') }, '正计时'),
          ),
        ),
        h('div', { className: 'zw-timer-clock' }, `${mm}:${ss}`),
        h(
          'div',
          { className: 'zw-row', style: { marginBottom: 10 } },
          h(
            'select',
            { className: 'zw-input', value: timer.courseCode, onChange: (e) => setTimer((t) => ({ ...t, courseCode: e.target.value })) },
            (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
            h('option', { value: 'ENGLISH' }, '英语词汇 / 听力'),
          ),
          h('input', {
            className: 'zw-input',
            placeholder: '本次学习备注（选填）',
            value: timer.note,
            onChange: (e) => setTimer((t) => ({ ...t, note: e.target.value })),
            style: { flex: 1, minWidth: 160 },
          }),
        ),
        h(
          'div',
          { className: 'zw-row' },
          h('button', { className: 'zw-btn zw-btn-primary', onClick: toggleRun }, timer.running ? '暂停' : elapsedSec > 0 ? '继续' : '开始专注'),
          h('button', { className: 'zw-btn', disabled: elapsedSec < 1 || saving, onClick: () => onSave(false) }, saving ? '保存中…' : '结束并打卡记录'),
          h('button', { className: 'zw-btn', disabled: elapsedSec === 0, onClick: resetTimer }, '重置'),
        ),
      )
    }

    const TUTOR_STYLE_OPTIONS = [
      ['direct', '直讲', '教材口径 + 采分关键词 + 易混坑'],
      ['socratic', '引导', '苏格拉底分步提问，启发思考'],
      ['exam', '实战', '真题命题视角 + 阅卷踩分模板'],
    ]

    const TTS_RATES = [0.8, 1.0, 1.25, 1.5]
    const TTS_RATE_KEY = 'study-workbench:tts-rate'
    const LEGACY_TTS_RATE_KEY = 'zikao-workbench:tts-rate'
    let ttsRunToken = 0

    function emitWorkbenchUpdated() {
      try {
        window.dispatchEvent(new CustomEvent('study-workbench:updated'))
      } catch {
        // ignore
      }
    }

    function isTtsSupported() {
      return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'
    }

    function loadSavedTtsRate() {
      try {
        const stored = window.localStorage.getItem(TTS_RATE_KEY) ?? window.localStorage.getItem(LEGACY_TTS_RATE_KEY)
        const raw = Number(stored)
        if (TTS_RATES.includes(raw)) return raw
      } catch {
        // ignore
      }
      return 1.0
    }

    function saveTtsRate(rate) {
      try {
        window.localStorage.setItem(TTS_RATE_KEY, String(rate))
      } catch {
        // ignore
      }
    }

    function cleanMarkdownForTts(text) {
      return String(text || '')
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .replace(/```[\s\S]*?```/g, '\n代码段\n')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, '')
        .replace(/^\s*#{1,6}\s+/gm, '')
        .replace(/^\s*[-*+]\s+/gm, '')
        .replace(/[*_~>|]+/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{2,}/g, '\n')
        .trim()
    }

    function splitByCodePoints(str, maxLen) {
      const chars = Array.from(str)
      const out = []
      for (let i = 0; i < chars.length; i += maxLen) {
        out.push(chars.slice(i, i + maxLen).join(''))
      }
      return out
    }

    function splitSpeechChunks(text, maxLen = 120) {
      const cleaned = cleanMarkdownForTts(text)
      if (!cleaned) return []
      const lines = cleaned.split('\n').map((l) => l.trim()).filter(Boolean)
      const sentences = []
      for (const line of lines) {
        const matches = line.match(/[^。！？；.!?;]+[。！？；.!?;]*/g) || [line]
        for (const m of matches) {
          const s = m.trim()
          if (s) sentences.push(s)
        }
      }
      const chunks = []
      let buf = ''
      for (const part of sentences) {
        const partLen = Array.from(part).length
        if (partLen > maxLen) {
          if (buf) {
            chunks.push(buf)
            buf = ''
          }
          chunks.push(...splitByCodePoints(part, maxLen))
          continue
        }
        const sep = buf && /[A-Za-z0-9.!?]$/.test(buf) && /^[A-Za-z0-9]/.test(part) ? ' ' : ''
        const candidate = buf ? `${buf}${sep}${part}` : part
        if (Array.from(candidate).length > maxLen) {
          if (buf) chunks.push(buf)
          buf = part
        } else {
          buf = candidate
        }
      }
      if (buf) chunks.push(buf)
      return chunks
    }

    function getAvailableVoices() {
      if (!isTtsSupported()) return []
      try {
        const list = window.speechSynthesis.getVoices()
        return Array.isArray(list) ? list : []
      } catch {
        return []
      }
    }

    const TTS_VOICE_KEY = 'study-workbench:tts-voice'
    const LEGACY_TTS_VOICE_KEY = 'zikao-workbench:tts-voice'
    const NOVELTY_VOICE_RE = /\b(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)\b/i

    function loadSavedTtsVoice() {
      try {
        const cur = window.localStorage.getItem(TTS_VOICE_KEY)
        if (cur !== null) return cur
        return window.localStorage.getItem(LEGACY_TTS_VOICE_KEY) || ''
      } catch {
        return ''
      }
    }

    function saveTtsVoice(voiceURI) {
      try {
        window.localStorage.removeItem(LEGACY_TTS_VOICE_KEY)
        window.localStorage.setItem(TTS_VOICE_KEY, voiceURI ? String(voiceURI) : '')
      } catch {
        // ignore
      }
    }

    function scoreZhVoice(v) {
      const name = String(v?.name || '')
      const lang = String(v?.lang || '')
      if (!/^zh/i.test(lang)) return -1000
      let score = /^zh[-_]CN/i.test(lang) ? 50 : 20
      if (NOVELTY_VOICE_RE.test(name)) score -= 200
      if (/Natural|Neural/i.test(name)) score += 140
      if (/Xiaoxiao|Yunxi|Xiaoyi|Yunjian|Yunyang/i.test(name)) score += 90
      if (/Premium|Enhanced|Siri/i.test(name)) score += 100
      if (/Google/i.test(name)) score += 70
      if (/Yaoyao|Kangkang|Tingting|Meijia|Sinji|Li-Mu|Yu-shu/i.test(name)) score += 35
      if (/Huihui/i.test(name)) score += 15
      return score
    }

    function getTtsPlatformTip() {
      const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : ''
      const plat = typeof navigator !== 'undefined' ? String(navigator.platform || '') : ''
      if (/Mac/i.test(plat) || /Macintosh|Mac OS X/i.test(ua)) {
        return 'Mac 音色优化：前往「系统设置 → 辅助功能 → 朗读内容 → 系统声音 → 管理声音 → 中文」免费下载 Tingting（优化）或 Siri 语音包，刷新页面即自动优选。'
      }
      if (/Win/i.test(plat) || /Windows/i.test(ua)) {
        return 'Windows 真人音色推荐：用 Microsoft Edge 打开本页即可免费自动启用 Xiaoxiao / Yunxi 神经网络真人音色；或在 Windows「设置 → 时间和语言 → 语音」中安装中文自然语音包。'
      }
      return '音色优化：推荐使用 Microsoft Edge（自带免费中文神经网络真人音色）或 Chrome 浏览器打开以获得更自然的人声。'
    }

    function getZhVoices() {
      return getAvailableVoices()
        .filter((v) => /^zh/i.test(String(v?.lang || '')) && !NOVELTY_VOICE_RE.test(String(v?.name || '')))
        .sort((a, b) => scoreZhVoice(b) - scoreZhVoice(a))
    }

    function pickZhVoice(preferredUri = '') {
      const voices = getAvailableVoices()
      const saved = preferredUri || loadSavedTtsVoice()
      if (saved) {
        const matched = voices.find((v) => v.voiceURI === saved || v.name === saved)
        if (matched) return matched
      }
      const zhRanked = getZhVoices()
      if (zhRanked.length > 0) return zhRanked[0]
      return (
        voices.find((v) => /^zh[-_]CN/i.test(v.lang)) ||
        voices.find((v) => /^zh/i.test(v.lang)) ||
        voices.find((v) => v.localService) ||
        voices[0] ||
        null
      )
    }

    function useTtsAvailable() {
      const [voices, setVoices] = useState(() => getZhVoices())
      const [browserAvail, setBrowserAvail] = useState(() => getAvailableVoices().length > 0)
      useEffect(() => {
        if (!isTtsSupported()) {
          setBrowserAvail(false)
          setVoices([])
          return
        }
        const refresh = () => {
          setBrowserAvail(getAvailableVoices().length > 0)
          setVoices(getZhVoices())
        }
        refresh()
        const synth = window.speechSynthesis
        if (typeof synth.addEventListener === 'function') {
          synth.addEventListener('voiceschanged', refresh)
          return () => synth.removeEventListener('voiceschanged', refresh)
        }
        const prevHandler = synth.onvoiceschanged
        synth.onvoiceschanged = refresh
        return () => {
          if (synth.onvoiceschanged === refresh) synth.onvoiceschanged = prevHandler || null
        }
      }, [])
      return { available: browserAvail || currentExternalTtsMode === 'external', zhVoices: voices }
    }

    let currentExternalTtsMode = 'browser'
    let activeExternalAudio = null
    let activeExternalAudioUrl = ''
    let activeExternalAbort = null

    function cleanupExternalAudio() {
      if (activeExternalAbort) {
        try {
          activeExternalAbort.abort()
        } catch {
          // ignore
        }
        activeExternalAbort = null
      }
      if (activeExternalAudio) {
        try {
          activeExternalAudio.onended = null
          activeExternalAudio.onerror = null
          activeExternalAudio.pause()
          activeExternalAudio.src = ''
        } catch {
          // ignore
        }
        activeExternalAudio = null
      }
      if (activeExternalAudioUrl) {
        try {
          URL.revokeObjectURL(activeExternalAudioUrl)
        } catch {
          // ignore
        }
        activeExternalAudioUrl = ''
      }
    }

    function stopSpeech() {
      ttsRunToken += 1
      cleanupExternalAudio()
      if (!isTtsSupported()) return
      try {
        window.speechSynthesis.cancel()
      } catch {
        // ignore
      }
    }

    function speakTextQueue(text, { rate = 1.0, onStart, onEnd, onError, forceBrowser = false } = {}) {
      const useExternal = !forceBrowser && currentExternalTtsMode === 'external'
      if (!useExternal && !isTtsSupported()) {
        if (onError) onError('当前浏览器不支持原生语音朗读')
        return false
      }
      const chunks = splitSpeechChunks(text, useExternal ? 280 : 120)
      if (chunks.length === 0) {
        if (onEnd) onEnd()
        return false
      }
      stopSpeech()
      const myToken = ttsRunToken

      if (useExternal) {
        let idx = 0
        const playNextExternal = async () => {
          if (myToken !== ttsRunToken) return
          if (idx >= chunks.length) {
            if (onEnd) onEnd()
            return
          }
          const controller = new AbortController()
          activeExternalAbort = controller
          try {
            const res = await fetch(`${API}/tts/speak`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({ text: chunks[idx], speed: rate }),
            })
            if (myToken !== ttsRunToken) return
            if (!res.ok) {
              let msg = `HTTP ${res.status}`
              try {
                const j = await res.json()
                if (j?.error?.message) msg = j.error.message
              } catch {
                // ignore
              }
              throw new Error(msg)
            }
            const blob = await res.blob()
            if (myToken !== ttsRunToken) return
            const url = URL.createObjectURL(blob)
            activeExternalAudioUrl = url
            const audio = new window.Audio(url)
            activeExternalAudio = audio
            audio.onended = () => {
              if (myToken !== ttsRunToken) return
              cleanupExternalAudio()
              idx += 1
              void playNextExternal()
            }
            audio.onerror = () => {
              if (myToken !== ttsRunToken) return
              cleanupExternalAudio()
              if (isTtsSupported()) {
                if (onError) onError('外置 TTS 音频播放失败，已自动回退浏览器原生语音')
                speakTextQueue(chunks.slice(idx).join(' '), { rate, onStart, onEnd, onError, forceBrowser: true })
              } else if (onError) {
                onError('外置 TTS 音频播放失败')
              }
            }
            await audio.play()
          } catch (err) {
            if (myToken !== ttsRunToken) return
            if (err?.name === 'AbortError') return
            cleanupExternalAudio()
            if (isTtsSupported()) {
              if (onError) onError(`外置 TTS 暂不可用（${err.message}），已自动回退浏览器原生语音`)
              speakTextQueue(chunks.slice(idx).join(' '), { rate, onStart, onEnd, onError, forceBrowser: true })
            } else if (onError) {
              onError(`外置 TTS 朗读失败：${err.message}`)
            }
          }
        }
        if (onStart) onStart()
        void playNextExternal()
        return true
      }

      const voice = pickZhVoice()
      let idx = 0

      const speakNext = () => {
        if (myToken !== ttsRunToken) return
        if (idx >= chunks.length) {
          if (onEnd) onEnd()
          return
        }
        const utter = new window.SpeechSynthesisUtterance(chunks[idx])
        utter.lang = voice?.lang || 'zh-CN'
        if (voice) utter.voice = voice
        utter.rate = rate
        utter.onend = () => {
          if (myToken !== ttsRunToken) return
          idx += 1
          speakNext()
        }
        utter.onerror = (ev) => {
          if (myToken !== ttsRunToken) return
          if (ev?.error === 'canceled' || ev?.error === 'interrupted') return
          if (onError) onError(`语音朗读失败：${ev?.error || '未知错误'}`)
        }
        try {
          window.speechSynthesis.speak(utter)
        } catch (err) {
          if (onError) onError(`语音朗读失败：${err.message}`)
        }
      }

      if (onStart) onStart()
      speakNext()
      return true
    }

    function ExternalTtsSettingsBlock({ ttsConfig, onSave, onNotify }) {
      const [mode, setMode] = useState(ttsConfig?.mode || 'browser')
      const [baseUrl, setBaseUrl] = useState(ttsConfig?.baseUrl || 'http://127.0.0.1:8880/v1')
      const [model, setModel] = useState(ttsConfig?.model || 'kokoro')
      const [voice, setVoice] = useState(ttsConfig?.voice || 'zf_xiaoxiao')
      const [apiKey, setApiKey] = useState('')
      const [saving, setSaving] = useState(false)
      const [testing, setTesting] = useState(false)
      const [showGuide, setShowGuide] = useState(false)
      const dirtyRef = useRef(false)

      useEffect(() => {
        if (dirtyRef.current) return
        setMode(ttsConfig?.mode || 'browser')
        setBaseUrl(ttsConfig?.baseUrl || 'http://127.0.0.1:8880/v1')
        setModel(ttsConfig?.model || 'kokoro')
        setVoice(ttsConfig?.voice || 'zf_xiaoxiao')
      }, [ttsConfig?.mode, ttsConfig?.baseUrl, ttsConfig?.model, ttsConfig?.voice])

      function applyPreset(p) {
        dirtyRef.current = true
        setMode('external')
        setBaseUrl(p.baseUrl)
        setModel(p.model)
        setVoice(p.voice)
      }

      async function handleSave(clearApiKey = false) {
        if (saving) return
        const editSnap = { mode, baseUrl, model, voice, apiKey }
        setSaving(true)
        try {
          const okSaved = await onSave(
            {
              ttsConfig: {
                mode,
                baseUrl: baseUrl.trim(),
                model: model.trim(),
                voice: voice.trim(),
                ...(clearApiKey ? { clearApiKey: true } : apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
              },
            },
            mode === 'external' ? '已启用外置本地 TTS 真人朗读' : '已切换为浏览器原生语音朗读',
          )
          if (okSaved) {
            dirtyRef.current = false
            if (editSnap.apiKey === apiKey) setApiKey('')
          }
        } finally {
          setSaving(false)
        }
      }

      async function handleTestSpeak() {
        if (testing) return
        stopSpeech()
        const myToken = ttsRunToken
        const controller = new AbortController()
        activeExternalAbort = controller
        setTesting(true)
        try {
          const res = await fetch(`${API}/tts/speak`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              text: '你好，这是外置本地真人语音朗读测试。祝你本次备考顺利高分通过！',
              speed: loadSavedTtsRate(),
              overrideConfig: {
                mode: 'external',
                baseUrl: baseUrl.trim(),
                model: model.trim(),
                voice: voice.trim(),
                ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
              },
            }),
          })
          if (myToken !== ttsRunToken) return
          if (!res.ok) {
            let msg = `HTTP ${res.status}`
            try {
              const j = await res.json()
              if (j?.error?.message) msg = j.error.message
            } catch {
              // ignore
            }
            throw new Error(msg)
          }
          const blob = await res.blob()
          if (myToken !== ttsRunToken) return
          const url = URL.createObjectURL(blob)
          activeExternalAudioUrl = url
          const audio = new window.Audio(url)
          activeExternalAudio = audio
          audio.onended = () => cleanupExternalAudio()
          audio.onerror = () => cleanupExternalAudio()
          try {
            await audio.play()
          } catch (playErr) {
            cleanupExternalAudio()
            throw playErr
          }
          if (myToken === ttsRunToken) onNotify('外置 TTS 连接成功，正在播放测试语音')
        } catch (err) {
          if (err?.name === 'AbortError' || myToken !== ttsRunToken) return
          cleanupExternalAudio()
          onNotify(`外置 TTS 测试失败：${err.message}`)
        } finally {
          setTesting(false)
        }
      }

      return h(
        'div',
        { className: 'zw-block', style: { cursor: 'default', flexDirection: 'column', alignItems: 'stretch', gap: 10, marginTop: 10, marginBottom: 0 } },
        h(
          'div',
          { className: 'zw-row', style: { justifyContent: 'space-between', flexWrap: 'wrap' } },
          h(
            'div',
            null,
            h('strong', null, '语音朗读引擎（可选外置本地真人 TTS 模型）'),
            h('div', { className: 'zw-sub' }, '默认零依赖浏览器原生语音；有音质需求可连接本机 Kokoro / Edge-TTS / Fish-Speech 等 OpenAI 兼容服务，断连自动回退'),
          ),
          h(
            'div',
            { className: 'zw-style-group' },
            [
              ['browser', '浏览器原生'],
              ['external', '外置本地 TTS'],
            ].map(([val, label]) =>
              h(
                'button',
                {
                  key: val,
                  type: 'button',
                  className: `zw-style-btn ${mode === val ? 'active' : ''}`,
                  onClick: () => {
                    dirtyRef.current = true
                    setMode(val)
                  },
                },
                label,
              ),
            ),
          ),
        ),
        mode === 'external'
          ? h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
              h(
                'div',
                { className: 'zw-row', style: { flexWrap: 'wrap' } },
                h('span', { className: 'zw-sub' }, '常用本地预设：'),
                [
                  { label: 'Kokoro-FastAPI (8880)', baseUrl: 'http://127.0.0.1:8880/v1', model: 'kokoro', voice: 'zf_xiaoxiao' },
                  { label: 'Edge-TTS 本地 (5050)', baseUrl: 'http://127.0.0.1:5050/v1', model: 'tts-1', voice: 'zh-CN-XiaoxiaoNeural' },
                  { label: 'Fish-Speech (8080)', baseUrl: 'http://127.0.0.1:8080/v1', model: 'fish-speech-1.5', voice: 'default' },
                  { label: '硅基流动 CosyVoice (国内云端)', baseUrl: 'https://api.siliconflow.cn/v1', model: 'FunAudioLLM/CosyVoice2-0.5B', voice: 'FunAudioLLM/CosyVoice2-0.5B:anna' },
                ].map((p) =>
                  h('button', { key: p.label, type: 'button', className: 'zw-btn', style: { padding: '3px 8px', fontSize: 12 }, onClick: () => applyPreset(p) }, p.label),
                ),
              ),
              h(
                'div',
                { className: 'zw-row', style: { flexWrap: 'wrap' } },
                h('input', {
                  className: 'zw-input',
                  placeholder: 'OpenAI 兼容地址（如 http://127.0.0.1:8880/v1）',
                  value: baseUrl,
                  onChange: (e) => { dirtyRef.current = true; setBaseUrl(e.target.value) },
                  style: { flex: 2, minWidth: 220 },
                }),
                h('input', {
                  className: 'zw-input',
                  placeholder: '模型名（如 kokoro）',
                  value: model,
                  onChange: (e) => { dirtyRef.current = true; setModel(e.target.value) },
                  style: { flex: 1, minWidth: 110 },
                }),
                h('input', {
                  className: 'zw-input',
                  placeholder: '音色名（如 zf_xiaoxiao）',
                  value: voice,
                  onChange: (e) => { dirtyRef.current = true; setVoice(e.target.value) },
                  style: { flex: 1, minWidth: 120 },
                }),
              ),
              h(
                'div',
                { className: 'zw-row', style: { flexWrap: 'wrap' } },
                h('input', {
                  className: 'zw-input',
                  type: 'password',
                  placeholder: ttsConfig?.hasApiKey ? 'API Key 已保存（留空保持不变）' : 'API Key（本地服务通常留空）',
                  value: apiKey,
                  onChange: (e) => { dirtyRef.current = true; setApiKey(e.target.value) },
                  style: { flex: 1, minWidth: 200 },
                }),
                ttsConfig?.hasApiKey
                  ? h('button', { type: 'button', className: 'zw-btn', disabled: saving, onClick: () => handleSave(true) }, '清空密钥')
                  : null,
                h('button', { type: 'button', className: 'zw-btn', disabled: testing, onClick: handleTestSpeak }, testing ? '测试中…' : '🔊 测试外置朗读'),
                h('button', { type: 'button', className: 'zw-btn', onClick: () => setShowGuide((v) => !v) }, showGuide ? '收起安装与费用指引' : '📖 安装教程 & 费用预估'),
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: saving, onClick: () => handleSave(false) }, saving ? '保存中…' : '保存朗读配置'),
              ),
              h(
                'div',
                { className: 'zw-sub', style: { fontSize: 11.5 } },
                '💡 本机免费模型（Kokoro / Edge-TTS / Fish-Speech）API Key 留空即可（¥0）；如改填付费云端 TTS API，请点上方「📖 安装教程 & 费用预估」先确认单价。',
              ),
              showGuide
                ? h(
                    'div',
                    {
                      className: 'zw-prompt-box',
                      style: { maxHeight: 'none', fontSize: 12.5, lineHeight: 1.6 },
                    },
                    h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '🌟 方案一（最省事 · 零安装 · ¥0）：直接用 Microsoft Edge 打开本页'),
                    h('div', { className: 'zw-sub', style: { marginBottom: 10 } }, '切回「浏览器原生」模式，Edge 自带免费微软 Xiaoxiao / Yunxi 真人神经网络音色，插件会自动选中，什么都不用装。'),
                    h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '🤖 方案二（小白推荐 · ¥0）：直接让 DSH 助手帮你装好本地真人语音'),
                    h('div', { className: 'zw-sub', style: { marginBottom: 6 } }, '不用自己记命令或配环境，点下面按钮复制一句话发到左侧 DSH 对话框，DSH 会自动检测你的电脑环境（Mac/Win/Python/Docker）帮你装好并启动：'),
                    h(
                      'div',
                      { className: 'zw-row', style: { marginBottom: 10, flexWrap: 'wrap' } },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'zw-btn zw-btn-primary',
                          style: { fontSize: 12 },
                          onClick: async () => {
                            const prompt = '请帮我在本机安装并启动一个免费的 OpenAI 兼容中文真人语音（TTS）本地服务，供我的 DSH 学习工作台使用。请先自动检测我电脑上有哪些环境（优先看是否有 Python / Docker），选最简单稳定的一种方式帮我装好并后台运行在 http://127.0.0.1:5050/v1（推荐 openai-edge-tts，使用 zh-CN-XiaoxiaoNeural 音色，免费免显卡；或 8880 端口的 Kokoro-FastAPI）。完成后告诉我服务地址、模型名和音色名，并帮我测试一下端口是否已连通。'
                            await copyText(prompt)
                            onNotify('已复制安装指令！直接粘贴发给左侧 DSH 对话框，助手会自动帮你装好')
                          },
                        },
                        '✨ 一键复制指令，发给 DSH 助手帮我装（Edge-TTS 免费真人音）',
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'zw-btn',
                          style: { fontSize: 12 },
                          onClick: async () => {
                            const prompt = '请帮我在本机安装并启动一个 100% 离线的 Kokoro-FastAPI 中文语音（TTS）本地服务（端口 http://127.0.0.1:8880/v1，模型 kokoro，音色 zf_xiaoxiao）。请先检测我的电脑环境（Mac/Win、Docker/Python），自动选择最简单的方式安装并在后台启动，完成后帮我验证端口连通性。'
                            await copyText(prompt)
                            onNotify('已复制离线 Kokoro 安装指令，发给左侧 DSH 对话框即可自动安装')
                          },
                        },
                        '复制离线 Kokoro 指令发给 DSH',
                      ),
                    ),
                    h('div', { style: { fontWeight: 600, marginBottom: 4 } }, '💳 方案三：国内直连 / 海外云端 TTS API 平台与费用预估（按每天刷 50 张卡 ≈ 6,000 字 / 每月 18 万字估算）'),
                    h('div', { className: 'zw-sub' }, '• 【国内直连 · 推荐】硅基流动 SiliconFlow（api.siliconflow.cn/v1 · CosyVoice2）：无需魔法、常带新人体验金，约 ¥0.05~0.15 / 万字 → 每月约 ¥1~3；'),
                    h('div', { className: 'zw-sub' }, '• 【中文高拟真】Fish Audio（fish.audio）：中文播音质感强，按字量计费，约 ¥0.1~0.2 / 万字 → 每月约 ¥2~4；'),
                    h('div', { className: 'zw-sub' }, '• 【国内大厂云】阿里云百炼 CosyVoice / 火山引擎豆包语音 / 讯飞开放平台：均支持国内直连与免费试用额度（需通过其 OpenAI 兼容网关或中转填入地址）；'),
                    h('div', { className: 'zw-sub' }, '• 【海外参考】OpenAI 官方 tts-1：约 $15 / 百万字符（≈ ¥1.1 / 万字）→ 每月约 ¥20（以上均为估算，实际以各平台官网实时计费为准，建议在控制台设置月度消费上限）。'),
                  )
                : null,
            )
          : h(
              'div',
              { className: 'zw-row' },
              ttsConfig?.mode === 'external'
                ? h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: saving, onClick: () => handleSave(false) }, saving ? '保存中…' : '确认切回浏览器原生')
                : null,
            ),
      )
    }

    function scoreToneClass(score) {
      if (score === null || score === undefined) return ''
      if (score < 60) return 'weak'
      if (score < 80) return 'mid'
      return 'good'
    }

    function CardsReviewTab({ courses, reviewEngine, initialFilter, refreshTick, onNotify, onOverviewChanged }) {
      const [courseFilter, setCourseFilter] = useState(initialFilter?.course || '')
      const [tagFilter, setTagFilter] = useState(initialFilter?.tag || '')
      const [includeAll, setIncludeAll] = useState(Boolean(initialFilter?.includeAll))
      const [queue, setQueue] = useState({ totalCards: 0, dueCount: 0, matchedCount: 0, items: [], warnings: [] })
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState(null)
      const [revealedCount, setRevealedCount] = useState(0)
      const [submitting, setSubmitting] = useState(false)
      const [showCreate, setShowCreate] = useState(false)
      const [showBatch, setShowBatch] = useState(false)
      const [newCourse, setNewCourse] = useState(courses?.[0]?.code || '')
      const [newTag, setNewTag] = useState('')
      const [newQ, setNewQ] = useState('')
      const [newA, setNewA] = useState('')
      const [batchCourse, setBatchCourse] = useState(courses?.[0]?.code || '')
      const [batchTag, setBatchTag] = useState('')
      const [batchText, setBatchText] = useState('')
      const [sourceMaterial, setSourceMaterial] = useState('')
      const [splitFallback, setSplitFallback] = useState('')
      const [ttsRate, setTtsRate] = useState(() => loadSavedTtsRate())
      const [ttsSpeaking, setTtsSpeaking] = useState(false)
      const [autoListen, setAutoListen] = useState(false)
      const [sessionReviewedIds, setSessionReviewedIds] = useState([])
      const [editingCard, setEditingCard] = useState(null)
      const [confirmDeleteCardId, setConfirmDeleteCardId] = useState('')
      const autoTimerRef = useRef(null)
      const queueReqSeqRef = useRef(0)
      const { available: ttsSupported, zhVoices } = useTtsAvailable()
      const [ttsVoiceUri, setTtsVoiceUri] = useState(() => loadSavedTtsVoice())
      const [showVoiceTip, setShowVoiceTip] = useState(false)

      useEffect(() => {
        if (!initialFilter || !initialFilter.seq) return
        setCourseFilter(initialFilter.course || '')
        setTagFilter(initialFilter.tag || '')
        setIncludeAll(Boolean(initialFilter.includeAll))
        setSessionReviewedIds([])
      }, [initialFilter?.seq])

      const clearAutoTimer = useCallback(() => {
        if (autoTimerRef.current) {
          clearTimeout(autoTimerRef.current)
          autoTimerRef.current = null
        }
      }, [])

      const stopCardSpeech = useCallback(() => {
        clearAutoTimer()
        stopSpeech()
        setTtsSpeaking(false)
      }, [clearAutoTimer])

      useEffect(() => () => stopCardSpeech(), [stopCardSpeech])

      useEffect(() => {
        stopCardSpeech()
        setSessionReviewedIds([])
        setQueue((prev) => ({ ...prev, items: [] }))
      }, [courseFilter, tagFilter, includeAll, stopCardSpeech])

      const fetchQueue = useCallback(async () => {
        const reqId = ++queueReqSeqRef.current
        setLoading(true)
        setLoadError(null)
        try {
          const qs = new URLSearchParams()
          if (courseFilter) qs.set('course', courseFilter)
          if (tagFilter) qs.set('tag', tagFilter)
          if (includeAll) qs.set('includeAll', 'true')
          const res = await apiFetch(`/cards/due?${qs.toString()}`)
          if (reqId !== queueReqSeqRef.current) return
          setQueue(res)
          setRevealedCount(0)
        } catch (err) {
          if (reqId !== queueReqSeqRef.current) return
          setLoadError(err.message)
        } finally {
          if (reqId === queueReqSeqRef.current) setLoading(false)
        }
      }, [courseFilter, tagFilter, includeAll])

      useEffect(() => {
        fetchQueue()
      }, [fetchQueue, refreshTick])

      const reviewedSet = new Set(sessionReviewedIds)
      const visibleItems = includeAll ? queue.items.filter((it) => !reviewedSet.has(it.cardId)) : queue.items
      const current = visibleItems[0] || null
      const answerPoints = current ? splitAnswerPoints(current.answer) : []
      const allRevealed = answerPoints.length > 0 && revealedCount >= answerPoints.length
      const answerTooLong = newA.trim().length > 100 || newA.split('\n').filter((l) => l.trim()).length > 3

      useEffect(() => {
        stopCardSpeech()
        if (!autoListen || !current || !ttsSupported) return
        const ptsCount = splitAnswerPoints(current.answer).length
        speakTextQueue(`题目：${current.question}`, {
          rate: ttsRate,
          onStart: () => setTtsSpeaking(true),
          onEnd: () => {
            autoTimerRef.current = setTimeout(() => {
              setRevealedCount(ptsCount)
              speakTextQueue(`参考答案：${current.answer}`, {
                rate: ttsRate,
                onStart: () => setTtsSpeaking(true),
                onEnd: () => setTtsSpeaking(false),
                onError: (msg) => { setTtsSpeaking(false); onNotify(msg) },
              })
            }, 3500)
          },
          onError: (msg) => { setTtsSpeaking(false); onNotify(msg) },
        })
      }, [current?.cardId, autoListen, ttsRate, ttsSupported, stopCardSpeech, onNotify])

      function handleSpeakPart(text) {
        clearAutoTimer()
        speakTextQueue(text, {
          rate: ttsRate,
          onStart: () => setTtsSpeaking(true),
          onEnd: () => setTtsSpeaking(false),
          onError: (msg) => { setTtsSpeaking(false); onNotify(msg) },
        })
      }

      function handleChangeTtsRate(val) {
        const next = Number(val)
        setTtsRate(next)
        saveTtsRate(next)
      }

      async function handleRate(quality) {
        if (!current || submitting) return
        const ratedCardId = current.cardId
        const seqBefore = queueReqSeqRef.current
        stopCardSpeech()
        setSubmitting(true)
        try {
          const res = await apiFetch('/cards/review', {
            method: 'POST',
            body: JSON.stringify({ cardId: ratedCardId, quality }),
          })
          onNotify(`已评分 · 下次复习：${res.sm2.dueDate}（间隔 ${res.sm2.intervalDays} 天）`)
          if (includeAll && seqBefore === queueReqSeqRef.current) {
            setSessionReviewedIds((prev) => (prev.includes(ratedCardId) ? prev : [...prev, ratedCardId]))
          }
          emitWorkbenchUpdated()
          if (seqBefore === queueReqSeqRef.current) {
            await fetchQueue()
          }
          await onOverviewChanged()
        } catch (err) {
          onNotify(`评分失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      async function handleSaveEditCard(e) {
        e.preventDefault()
        if (!editingCard || submitting) return
        if (!editingCard.question.trim() || !editingCard.answer.trim()) {
          onNotify('问题与答案不能为空')
          return
        }
        setSubmitting(true)
        try {
          const res = await apiFetch('/cards/update', {
            method: 'POST',
            body: JSON.stringify({
              courseCode: editingCard.courseCode,
              cardId: editingCard.cardId,
              tag: editingCard.tag.trim() || '未分类',
              question: editingCard.question.trim(),
              answer: editingCard.answer.trim(),
            }),
          })
          setEditingCard(null)
          onNotify(res.migratedFrom ? '卡片已保存，复习进度已自动迁移' : '卡片已保存并同步至 背诵卡.md')
          emitWorkbenchUpdated()
          await fetchQueue()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`保存卡片失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      async function handleDeleteCard(card) {
        if (!card || submitting) return
        stopCardSpeech()
        setSubmitting(true)
        try {
          await apiFetch('/cards/delete', {
            method: 'POST',
            body: JSON.stringify({ courseCode: card.courseCode, cardId: card.cardId }),
          })
          setConfirmDeleteCardId('')
          setEditingCard(null)
          onNotify('已删除该背诵卡并同步更新 背诵卡.md')
          emitWorkbenchUpdated()
          await fetchQueue()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`删除卡片失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      useEffect(() => {
        if (!current) {
          setEditingCard(null)
          setConfirmDeleteCardId('')
        } else {
          setConfirmDeleteCardId('')
        }
      }, [current?.cardId])

      useEffect(() => {
        function onKeyDown(e) {
          if (!current || editingCard || confirmDeleteCardId || showCreate || showBatch || submitting) return
          if (e.defaultPrevented || e.repeat || e.isComposing || e.keyCode === 229) return
          if (e.ctrlKey || e.metaKey || e.altKey) return
          const target = e.target
          const tag = target && target.tagName ? target.tagName.toUpperCase() : ''
          if (
            tag === 'INPUT' ||
            tag === 'TEXTAREA' ||
            tag === 'SELECT' ||
            tag === 'BUTTON' ||
            tag === 'A' ||
            tag === 'SUMMARY' ||
            target?.isContentEditable ||
            (typeof target?.closest === 'function' && target.closest('button, a, summary, input, textarea, select, [contenteditable="true"]'))
          ) {
            return
          }

          if (e.code === 'Space') {
            e.preventDefault()
            if (!allRevealed) {
              setRevealedCount(answerPoints.length)
            }
            return
          }
          if (e.code === 'ArrowRight' || e.code === 'KeyN') {
            if (!allRevealed) {
              e.preventDefault()
              setRevealedCount((c) => Math.min(answerPoints.length, c + 1))
            }
            return
          }
          if (e.code === 'KeyL' && ttsSupported) {
            e.preventDefault()
            if (ttsSpeaking) stopCardSpeech()
            else handleSpeakPart(revealedCount > 0 ? current.answer : current.question)
            return
          }
          if (allRevealed) {
            const ratingMap = { Digit1: 1, Digit2: 3, Digit3: 4, Digit4: 5 }
            if (Object.hasOwn(ratingMap, e.code)) {
              e.preventDefault()
              handleRate(ratingMap[e.code])
            }
          }
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [current, editingCard, confirmDeleteCardId, showCreate, showBatch, submitting, allRevealed, answerPoints.length, revealedCount, ttsSupported, ttsSpeaking, stopCardSpeech])

      async function saveNewCard(keepOpen) {
        if (!newCourse || !newQ.trim() || !newA.trim()) return
        setSubmitting(true)
        try {
          await apiFetch('/cards/create', {
            method: 'POST',
            body: JSON.stringify({
              courseCode: newCourse,
              tag: newTag.trim() || '工作台新增',
              question: newQ.trim(),
              answer: newA.trim(),
            }),
          })
          setNewQ('')
          setNewA('')
          if (!keepOpen) setShowCreate(false)
          onNotify(keepOpen ? '已保存，可继续录入下一个知识点' : '已新增背诵卡并写入对应科目的 背诵卡.md')
          await fetchQueue()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`新增失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      async function handleSwitchEngine(nextEngine) {
        if (nextEngine === reviewEngine || submitting) return
        setSubmitting(true)
        try {
          await apiFetch('/profile/review-engine', { method: 'PUT', body: JSON.stringify({ reviewEngine: nextEngine }) })
          onNotify(nextEngine === 'fsrs' ? '已切换为 FSRS 记忆曲线引擎（动态稳定度 S / 难度 D）' : '已切换为经典 SM-2 引擎')
          await onOverviewChanged()
          await fetchQueue()
        } catch (err) {
          onNotify(`切换引擎失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      async function handleAiSplitAndImport() {
        if (!sourceMaterial.trim()) {
          onNotify('请先粘贴一段教材或考纲文字')
          return
        }
        setSubmitting(true)
        try {
          const res = await apiFetch('/ai/split-cards', {
            method: 'POST',
            body: JSON.stringify({
              courseCode: batchCourse,
              defaultTag: batchTag.trim() || 'AI拆卡',
              sourceText: sourceMaterial.trim(),
              autoImport: true,
            }),
          })
          setSourceMaterial('')
          setSplitFallback('')
          setShowBatch(false)
          onNotify(`AI 拆卡完成并直接入库：新增 ${res.addedCount} 张，跳过重复 ${res.skippedCount} 张`)
          await fetchQueue()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`AI 直连拆卡失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      async function handleSplitMaterialPrompt() {
        if (!sourceMaterial.trim()) {
          onNotify('请先粘贴一段教材或考纲文字')
          return
        }
        setSubmitting(true)
        try {
          const res = await apiFetch('/prompts/build', {
            method: 'POST',
            body: JSON.stringify({ action: 'split_to_cards', courseCode: batchCourse, sourceText: sourceMaterial.trim() }),
          })
          const copied = await copyText(res.prompt)
          setSplitFallback(copied ? '' : res.prompt)
          onNotify(copied ? 'AI 拆卡指令已复制，发给 DSH 助教后把生成的 Q/A 贴回下方即可批量导入' : '请在下方手动复制拆卡指令')
        } catch (err) {
          onNotify(`生成失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      async function handleBatchImport(e) {
        e.preventDefault()
        if (!batchCourse || !batchText.trim()) return
        setSubmitting(true)
        try {
          const res = await apiFetch('/cards/batch-create', {
            method: 'POST',
            body: JSON.stringify({ courseCode: batchCourse, defaultTag: batchTag.trim() || '批量导入', rawText: batchText }),
          })
          setBatchText('')
          setShowBatch(false)
          onNotify(`批量导入成功：新增 ${res.addedCount} 张，跳过重复 ${res.skippedCount} 张`)
          await fetchQueue()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`批量导入失败：${err.message}`)
        } finally {
          setSubmitting(false)
        }
      }

      return h(
        'div',
        null,
        h(WarningsBox, { warnings: queue.warnings }),
        h(
          'div',
          { className: 'zw-card' },
          h(
            'div',
            { className: 'zw-row', style: { justifyContent: 'space-between' } },
            h(
              'div',
              { className: 'zw-row' },
              h(
                'select',
                { className: 'zw-input', value: courseFilter, onChange: (e) => { setCourseFilter(e.target.value); setTagFilter('') } },
                h('option', { value: '' }, '全部科目'),
                (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
              ),
              tagFilter
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'zw-btn zw-btn-warn',
                      title: '点击清除考点筛选',
                      onClick: () => setTagFilter(''),
                    },
                    `考点：${tagFilter} ×`,
                  )
                : null,
              h(
                'label',
                { className: 'zw-row', style: { fontSize: 13, cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: includeAll, onChange: (e) => setIncludeAll(e.target.checked) }),
                '显示未到期卡片',
              ),
              h('span', { className: 'zw-pill' }, `当前筛选到期 ${queue.dueCount} / 总计 ${queue.totalCards}`),
            ),
            h(
              'div',
              { className: 'zw-row' },
              h(
                'select',
                {
                  className: 'zw-input',
                  value: reviewEngine || 'sm2',
                  title: '记忆调度算法',
                  onChange: (e) => handleSwitchEngine(e.target.value),
                },
                h('option', { value: 'sm2' }, '算法：SM-2'),
                h('option', { value: 'fsrs' }, '算法：FSRS 曲线'),
              ),
              h('button', { className: 'zw-btn', onClick: () => { setShowBatch((v) => !v); setShowCreate(false) } }, showBatch ? '收起批量/拆卡' : 'AI 拆卡 / 批量导入'),
              h('button', { className: 'zw-btn zw-btn-primary', onClick: () => { setShowCreate((v) => !v); setShowBatch(false) } }, showCreate ? '收起表单' : '+ 新增背诵卡'),
            ),
          ),
        ),
        showBatch
          ? h(
              'div',
              { className: 'zw-card' },
              h('div', { className: 'zw-card-title' }, '教材段落 → AI 一键拆成单考点卡片（直连 DSH 模型，无需复制粘贴）'),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'select',
                  { className: 'zw-input', value: batchCourse, disabled: submitting, onChange: (e) => { setBatchCourse(e.target.value); setSplitFallback('') } },
                  (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
                ),
                h('input', { className: 'zw-input', placeholder: '默认章节标签（如：第二章·审美活动）', value: batchTag, onChange: (e) => setBatchTag(e.target.value), style: { flex: 1 } }),
              ),
              h('textarea', {
                className: 'zw-textarea',
                rows: 4,
                placeholder: '把教材/笔记/考纲段落直接贴在这里，点下方蓝色按钮，AI 自动拆成一卡一考点并直接入库…',
                value: sourceMaterial,
                disabled: submitting, onChange: (e) => { setSourceMaterial(e.target.value); setSplitFallback('') },
                style: { marginBottom: 8 },
              }),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 10 } },
                h('button', { className: 'zw-btn zw-btn-primary', type: 'button', disabled: submitting, onClick: handleAiSplitAndImport }, submitting ? 'AI 正在拆卡入库…' : 'AI 一键拆卡并直接入库'),
                h('button', { className: 'zw-btn', type: 'button', disabled: submitting, onClick: handleSplitMaterialPrompt }, '兜底：仅复制指令'),
              ),
              h(ManualCopy, { text: splitFallback }),
              h(
                'details',
                { style: { marginTop: 6 } },
                h('summary', { className: 'zw-sub', style: { cursor: 'pointer' } }, '高级：手动粘贴已有 Q: / A: 文本批量导入'),
                h(
                  'form',
                  { onSubmit: handleBatchImport, style: { marginTop: 8 } },
                  h('textarea', {
                    className: 'zw-textarea',
                    rows: 4,
                    placeholder: '粘贴多组 Q: / A: 卡片文本（支持 ## 标签、多张连贴）',
                    value: batchText,
                    onChange: (e) => setBatchText(e.target.value),
                    style: { marginBottom: 8 },
                  }),
                  h('button', { className: 'zw-btn', type: 'submit', disabled: submitting }, submitting ? '导入中…' : '批量导入并去重'),
                ),
              ),
            )
          : null,
        showCreate
          ? h(
              'form',
              { className: 'zw-card', onSubmit: (e) => { e.preventDefault(); saveNewCard(false) } },
              h('div', { className: 'zw-card-title' }, '新增原子化背诵卡（一卡只问 1 个知识点）'),
              h('div', { className: 'zw-sub', style: { marginBottom: 10 } }, '原则：一个问题只考一个采分点，答案尽量 1~2 句；多个考点请点「保存并继续加下一张」拆开背。'),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'select',
                  { className: 'zw-input', value: newCourse, onChange: (e) => setNewCourse(e.target.value) },
                  (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
                ),
                h('input', { className: 'zw-input', placeholder: '标签 / 章节（如：先秦·诗经）', value: newTag, onChange: (e) => setNewTag(e.target.value), style: { flex: 1 } }),
              ),
              h('input', { className: 'zw-input', placeholder: '问题（Q：只问 1 个具体知识点）', value: newQ, onChange: (e) => setNewQ(e.target.value), style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 } }),
              h('textarea', { className: 'zw-textarea', rows: 3, placeholder: '采分点答案（A：简短直给，1~2 行最佳）', value: newA, onChange: (e) => setNewA(e.target.value), style: { marginBottom: 8 } }),
              answerTooLong ? h('div', { className: 'zw-sub', style: { color: '#d97706', marginBottom: 8 } }, '提示：这条答案知识点偏多，建议拆成 2~3 张独立短卡。') : null,
              h(
                'div',
                { className: 'zw-row' },
                h('button', { className: 'zw-btn zw-btn-primary', type: 'submit', disabled: submitting }, submitting ? '保存中…' : '保存卡片'),
                h('button', { className: 'zw-btn', type: 'button', disabled: submitting, onClick: () => saveNewCard(true) }, '保存并继续加下一张'),
              ),
            )
          : null,
        loadError
          ? h('div', { className: 'zw-error' }, `加载卡片失败：${loadError}`, h('button', { className: 'zw-btn', style: { marginLeft: 10 }, onClick: fetchQueue }, '重试'))
          : loading
            ? h('div', { className: 'zw-card' }, '正在加载到期卡片…')
            : current
              ? h(
                  'div',
                  { className: 'zw-flashcard' },
                  h(
                    'div',
                    { className: 'zw-row', style: { justifyContent: 'space-between' } },
                    h(
                      'div',
                      { className: 'zw-row' },
                      h('span', { className: 'zw-pill' }, `${current.courseCode} ${current.courseName || ''}`),
                      h('span', { className: 'zw-pill' }, current.tag),
                      h(
                        'span',
                        { className: 'zw-pill' },
                        current.isNew
                          ? '新卡'
                          : current.sm2.engine === 'fsrs' && current.sm2.stability
                            ? `FSRS · 复习 ${current.sm2.repetitions} 次 · 稳定度 ${current.sm2.stability}天 / 难度 ${current.sm2.difficulty}`
                            : `SM-2 · 复习 ${current.sm2.repetitions} 次 · EF ${current.sm2.easeFactor}`,
                      ),
                    ),
                    h(
                      'div',
                      { className: 'zw-row' },
                      h('span', { className: 'zw-sub' }, `队列剩余 ${visibleItems.length} 张`),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'zw-btn',
                          style: { padding: '4px 10px', fontSize: 12 },
                          onClick: () =>
                            setEditingCard(
                              editingCard?.cardId === current.cardId
                                ? null
                                : {
                                    cardId: current.cardId,
                                    courseCode: current.courseCode,
                                    tag: current.tag || '',
                                    question: current.question || '',
                                    answer: current.answer || '',
                                  },
                            ),
                        },
                        editingCard?.cardId === current.cardId ? '取消编辑' : '✏️ 编辑',
                      ),
                      confirmDeleteCardId === current.cardId
                        ? h(
                            'div',
                            { className: 'zw-row', style: { gap: 4 } },
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'zw-btn zw-btn-danger',
                                style: { padding: '4px 10px', fontSize: 12 },
                                disabled: submitting,
                                onClick: () => handleDeleteCard(current),
                              },
                              '确认删除',
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'zw-btn',
                                style: { padding: '4px 8px', fontSize: 12 },
                                onClick: () => setConfirmDeleteCardId(''),
                              },
                              '取消',
                            ),
                          )
                        : h(
                            'button',
                            {
                              type: 'button',
                              className: 'zw-btn',
                              style: { padding: '4px 10px', fontSize: 12 },
                              onClick: () => setConfirmDeleteCardId(current.cardId),
                            },
                            '🗑 删除',
                          ),
                    ),
                  ),
                  editingCard?.cardId === current.cardId
                    ? h(
                        'form',
                        {
                          onSubmit: handleSaveEditCard,
                          style: {
                            marginTop: 12,
                            marginBottom: 14,
                            padding: 12,
                            borderRadius: 10,
                            border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))',
                          },
                        },
                        h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, '行内编辑卡片（改题干将自动迁移 SM-2/FSRS 复习进度）'),
                        h('input', {
                          className: 'zw-input',
                          placeholder: '标签 / 章节',
                          value: editingCard.tag,
                          onChange: (e) => setEditingCard((p) => ({ ...p, tag: e.target.value })),
                          style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 },
                        }),
                        h('input', {
                          className: 'zw-input',
                          placeholder: '问题（Q）',
                          value: editingCard.question,
                          onChange: (e) => setEditingCard((p) => ({ ...p, question: e.target.value })),
                          style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 },
                        }),
                        h('textarea', {
                          className: 'zw-textarea',
                          rows: 4,
                          placeholder: '答案（A）',
                          value: editingCard.answer,
                          onChange: (e) => setEditingCard((p) => ({ ...p, answer: e.target.value })),
                          style: { marginBottom: 8 },
                        }),
                        h(
                          'div',
                          { className: 'zw-row' },
                          h('button', { type: 'submit', className: 'zw-btn zw-btn-primary', disabled: submitting }, submitting ? '保存中…' : '保存修改'),
                          h('button', { type: 'button', className: 'zw-btn', onClick: () => setEditingCard(null) }, '取消'),
                        ),
                      )
                    : null,
                  h('div', { className: 'zw-flash-q' }, current.question),
                  ttsSupported
                    ? h(
                        'div',
                        { className: 'zw-row', style: { marginBottom: 12 } },
                        h('button', { type: 'button', className: 'zw-btn', onClick: () => handleSpeakPart(current.question) }, '🔊 读题'),
                        h('button', { type: 'button', className: 'zw-btn', onClick: () => { setRevealedCount(answerPoints.length); handleSpeakPart(current.answer) } }, '🔊 读答案'),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: `zw-btn ${autoListen ? 'zw-btn-primary' : ''}`,
                            title: '自动朗读题干 → 停顿 3.5 秒思考 → 自动翻面读答案',
                            onClick: () => setAutoListen((v) => !v),
                          },
                          autoListen ? '🎧 自动听背：开' : '🎧 自动听背',
                        ),
                        ttsSpeaking ? h('button', { type: 'button', className: 'zw-btn zw-btn-warn', onClick: stopCardSpeech }, '⏹ 停止') : null,
                        h(
                          'select',
                          { className: 'zw-input', value: String(ttsRate), title: '朗读语速', onChange: (e) => handleChangeTtsRate(e.target.value) },
                          TTS_RATES.map((r) => h('option', { key: r, value: String(r) }, `${r}x`)),
                        ),
                        zhVoices.length > 0
                          ? h(
                              'select',
                              {
                                className: 'zw-input',
                                value: ttsVoiceUri,
                                title: '切换中文朗读音色',
                                style: { maxWidth: 180 },
                                onChange: (e) => {
                                  const uri = e.target.value
                                  setTtsVoiceUri(uri)
                                  saveTtsVoice(uri)
                                  stopCardSpeech()
                                },
                              },
                              h('option', { value: '' }, `自动优选（${zhVoices[0]?.name || '中文'}）`),
                              zhVoices.map((v) => h('option', { key: v.voiceURI, value: v.voiceURI }, v.name)),
                            )
                          : null,
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'zw-btn',
                            style: { padding: '4px 8px', fontSize: 12 },
                            title: '查看当前系统的真人音色优化方法',
                            onClick: () => setShowVoiceTip((v) => !v),
                          },
                          showVoiceTip ? '收起音色提示' : '💡 音色优化',
                        ),
                      )
                    : null,
                  ttsSupported && showVoiceTip
                    ? h(
                        'div',
                        {
                          className: 'zw-sub',
                          style: {
                            marginBottom: 12,
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'var(--dsw-alias-bg-l2, rgba(128,128,128,0.1))',
                            lineHeight: 1.5,
                          },
                        },
                        getTtsPlatformTip(),
                      )
                    : null,
                  revealedCount > 0
                    ? h(
                        'div',
                        { className: 'zw-flash-a' },
                        answerPoints.slice(0, revealedCount).map((line, idx) =>
                          h('div', { key: idx, style: { marginBottom: idx < revealedCount - 1 ? 6 : 0 } }, line),
                        ),
                      )
                    : null,
                  allRevealed
                    ? h(
                        'div',
                        { className: 'zw-rate-grid' },
                        h('button', { className: 'zw-rate-btn zw-rate-1', disabled: submitting, onClick: () => handleRate(1) }, h('span', null, '忘了'), h('span', { className: 'zw-rate-sub' }, '明天重来')),
                        h('button', { className: 'zw-rate-btn zw-rate-3', disabled: submitting, onClick: () => handleRate(3) }, h('span', null, '困难'), h('span', { className: 'zw-rate-sub' }, '记起较慢')),
                        h('button', { className: 'zw-rate-btn zw-rate-4', disabled: submitting, onClick: () => handleRate(4) }, h('span', null, '良好'), h('span', { className: 'zw-rate-sub' }, '正常推进')),
                        h('button', { className: 'zw-rate-btn zw-rate-5', disabled: submitting, onClick: () => handleRate(5) }, h('span', null, '简单'), h('span', { className: 'zw-rate-sub' }, '拉长间隔')),
                      )
                    : h(
                        'div',
                        { className: 'zw-row' },
                        answerPoints.length > 1
                          ? h(
                              'button',
                              { className: 'zw-btn zw-btn-primary', onClick: () => setRevealedCount((c) => Math.min(answerPoints.length, c + 1)) },
                              revealedCount === 0
                                ? `逐条显示第 1 / ${answerPoints.length} 条要点`
                                : `继续显示第 ${revealedCount + 1} / ${answerPoints.length} 条`,
                            )
                          : null,
                        h(
                          'button',
                          { className: answerPoints.length > 1 ? 'zw-btn' : 'zw-btn zw-btn-primary', onClick: () => setRevealedCount(answerPoints.length) },
                          answerPoints.length > 1 ? '一次显示全部答案' : '显示答案',
                        ),
                      ),
                  h(
                    'div',
                    { className: 'zw-sub', style: { marginTop: 12, fontSize: 11.5, opacity: 0.78 } },
                    '⌨️ 快捷键：Space 翻面 · → / N 逐条揭示 · 1 忘了 / 2 困难 / 3 良好 / 4 简单 · L 朗读',
                  ),
                )
              : includeAll && sessionReviewedIds.length > 0
                ? h(
                    'div',
                    { className: 'zw-card' },
                    h('div', { className: 'zw-card-title' }, `本轮定向练习已完成（已巩固 ${sessionReviewedIds.length} 张）`),
                    h('p', { className: 'zw-sub', style: { marginBottom: 12 } }, '本轮卡片均已评分并移除，避免误重复拉长间隔。如需继续强化可手动开启下一轮。'),
                    h('button', { type: 'button', className: 'zw-btn zw-btn-primary', onClick: () => setSessionReviewedIds([]) }, '再刷一轮'),
                  )
                : h(
                    'div',
                    { className: 'zw-card' },
                    h('div', { className: 'zw-card-title' }, (queue.globalTotalCards ?? queue.totalCards) === 0 ? '还没有记忆卡片' : '太棒了，当前到期卡片已全部复习完！'),
                    h('p', { className: 'zw-sub', style: { marginBottom: 14 } }, (queue.globalTotalCards ?? queue.totalCards) === 0 ? '把复杂知识拆成短小的记忆卡，每天只需几分钟智能记忆复习就能牢记要点。你可以直接粘贴一段笔记让 AI 自动拆卡，或手动新建第一张。' : '勾选上方「显示未到期卡片」可提前巩固，或去「模拟测验」检验成果。'),
                    (queue.globalTotalCards ?? queue.totalCards) === 0
                      ? h(
                          'div',
                          { className: 'zw-row' },
                          h('button', { type: 'button', className: 'zw-btn zw-btn-primary', onClick: () => { setShowBatch(true); setShowCreate(false) } }, '✨ 粘贴笔记让 AI 拆成记忆卡'),
                          h('button', { type: 'button', className: 'zw-btn', onClick: () => { setShowCreate(true); setShowBatch(false) } }, '+ 手动新建第一张卡片'),
                        )
                      : null,
                  ),
      )
    }

    function MistakesTab({ courses, refreshTick, onNotify, onOverviewChanged, onJumpQuiz }) {
      const [courseFilter, setCourseFilter] = useState('')
      const [statusFilter, setStatusFilter] = useState('')
      const [typeFilter, setTypeFilter] = useState('')
      const [keyword, setKeyword] = useState('')
      const [listData, setListData] = useState({ items: [], summary: { total: 0, pending: 0, reviewing: 0, mastered: 0, unmastered: 0 }, warnings: [] })
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState(null)
      const [busy, setBusy] = useState(false)
      const [showCreate, setShowCreate] = useState(false)
      const [formCourse, setFormCourse] = useState(courses?.[0] ? `${courses[0].code} ${courses[0].name}` : '')
      const [formType, setFormType] = useState('单选')
      const [formTopic, setFormTopic] = useState('')
      const [formOrigQ, setFormOrigQ] = useState('')
      const [formMy, setFormMy] = useState('')
      const [formStd, setFormStd] = useState('')
      const [formReason, setFormReason] = useState('')
      const [manualCoursePick, setManualCoursePick] = useState({})
      const [variantMap, setVariantMap] = useState({})
      const [variantLoadingId, setVariantLoadingId] = useState('')
      const [editingMistake, setEditingMistake] = useState(null)
      const [confirmDeleteMistakeId, setConfirmDeleteMistakeId] = useState('')

      const fetchMistakes = useCallback(async () => {
        setLoading(true)
        setLoadError(null)
        try {
          const qs = new URLSearchParams()
          if (courseFilter) qs.set('course', courseFilter)
          if (statusFilter) qs.set('status', statusFilter)
          if (typeFilter) qs.set('questionType', typeFilter)
          if (keyword.trim()) qs.set('q', keyword.trim())
          const res = await apiFetch(`/mistakes?${qs.toString()}`)
          setListData(res)
        } catch (err) {
          setLoadError(err.message)
        } finally {
          setLoading(false)
        }
      }, [courseFilter, statusFilter, typeFilter, keyword])

      useEffect(() => {
        fetchMistakes()
      }, [fetchMistakes, refreshTick])

      async function handleSaveEditMistake(e) {
        e.preventDefault()
        if (!editingMistake || busy) return
        if (!editingMistake.topic.trim() || !editingMistake.standardAnswer.trim()) {
          onNotify('考点和正确答案/采分点不能为空')
          return
        }
        setBusy(true)
        try {
          const res = await apiFetch('/mistakes/update', {
            method: 'POST',
            body: JSON.stringify({
              mistakeId: editingMistake.mistakeId,
              expectedFingerprint: editingMistake.fingerprint || undefined,
              course: editingMistake.course.trim(),
              questionType: editingMistake.questionType.trim() || '自测',
              topic: editingMistake.topic.trim(),
              originalQuestion: editingMistake.originalQuestion.trim(),
              myAnswer: editingMistake.myAnswer.trim() || '未作答',
              standardAnswer: editingMistake.standardAnswer.trim(),
              reason: editingMistake.reason.trim() || '待复盘',
            }),
          })
          setEditingMistake(null)
          onNotify(res.migratedFrom ? '错题已更新，状态与复习次数已自动保留' : '错题已保存并同步至 错题本.md')
          await fetchMistakes()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`更新错题失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleDeleteMistake(mistake) {
        const mistakeId = typeof mistake === 'string' ? mistake : mistake?.mistakeId
        const expectedFingerprint = typeof mistake === 'object' && mistake ? mistake.fingerprint : undefined
        if (!mistakeId || busy) return
        setBusy(true)
        try {
          await apiFetch('/mistakes/delete', {
            method: 'POST',
            body: JSON.stringify({ mistakeId, expectedFingerprint }),
          })
          setConfirmDeleteMistakeId('')
          if (editingMistake?.mistakeId === mistakeId) setEditingMistake(null)
          onNotify('已删除该条错题并同步更新 错题本.md')
          await fetchMistakes()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`删除错题失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleCreate(e) {
        e.preventDefault()
        if (!formTopic.trim() || !formStd.trim()) return
        setBusy(true)
        try {
          await apiFetch('/mistakes/create', {
            method: 'POST',
            body: JSON.stringify({
              course: formCourse || '未分类',
              questionType: formType,
              topic: formTopic.trim(),
              originalQuestion: formOrigQ.trim(),
              myAnswer: formMy.trim(),
              standardAnswer: formStd.trim(),
              reason: formReason.trim(),
            }),
          })
          setFormTopic('')
          setFormOrigQ('')
          setFormMy('')
          setFormStd('')
          setFormReason('')
          setShowCreate(false)
          onNotify('已追加写入 错题本.md')
          await fetchMistakes()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`新增错题失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleStatus(mistakeId, status) {
        setBusy(true)
        try {
          await apiFetch('/mistakes/status', {
            method: 'POST',
            body: JSON.stringify({ mistakeId, status, incrementReview: status !== 'pending' }),
          })
          onNotify(`已标记为「${STATUS_LABEL[status]}」`)
          await fetchMistakes()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`更新失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleToCard(m) {
        // P1-12：无法自动识别科目时绝不静默落入第一门课，要求用户显式选择
        const targetCode = m.courseCode || manualCoursePick[m.mistakeId] || ''
        if (!targetCode) {
          onNotify('该错题未匹配到配置科目，请先在旁边下拉框选择目标科目再转卡')
          return
        }
        setBusy(true)
        try {
          await apiFetch('/mistakes/to-card', {
            method: 'POST',
            body: JSON.stringify({
              mistakeId: m.mistakeId,
              courseCode: targetCode,
              tag: `错题转化·${m.questionType}`,
              question: m.originalQuestion ? `${m.topic}：${m.originalQuestion.split('\n')[0]}` : m.topic,
              answer: m.standardAnswer,
            }),
          })
          onNotify('已转化为背诵卡并加入 SM-2 复习队列')
          await fetchMistakes()
          await onOverviewChanged()
        } catch (err) {
          onNotify(`转卡失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleDirectVariant(m) {
        setVariantLoadingId(m.mistakeId)
        try {
          const res = await apiFetch('/ai/variant-question', {
            method: 'POST',
            body: JSON.stringify({ mistakeId: m.mistakeId }),
          })
          setVariantMap((prev) => ({ ...prev, [m.mistakeId]: res }))
          onNotify('已生成 2 道同类变式题，直接在下方作答核对吧！')
        } catch (err) {
          onNotify(`AI 直连出题失败：${err.message}`)
        } finally {
          setVariantLoadingId('')
        }
      }

      function handleExportPrint(mode) {
        const qs = new URLSearchParams()
        qs.set('mode', mode)
        if (courseFilter) qs.set('course', courseFilter)
        if (statusFilter) qs.set('status', statusFilter)
        if (typeFilter) qs.set('questionType', typeFilter)
        if (keyword.trim()) qs.set('q', keyword.trim())
        window.open(`${API}/mistakes/export?${qs.toString()}`, '_blank', 'noopener,noreferrer')
      }

      const { summary } = listData

      return h(
        'div',
        null,
        h(WarningsBox, { warnings: listData.warnings }),
        h(
          'div',
          { className: 'zw-card' },
          h(
            'div',
            { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 8 } },
            h(
              'div',
              { className: 'zw-row' },
              h('span', { className: 'zw-pill zw-status-pending' }, `待复盘 ${summary.pending}`),
              h('span', { className: 'zw-pill zw-status-reviewing' }, `重做中 ${summary.reviewing}`),
              h('span', { className: 'zw-pill zw-status-mastered' }, `已掌握 ${summary.mastered}`),
            ),
            h(
              'div',
              { className: 'zw-row' },
              h('button', { className: 'zw-btn', onClick: () => handleExportPrint('practice') }, '打印重做卷'),
              h('button', { className: 'zw-btn', onClick: () => handleExportPrint('review') }, '导出解析 PDF'),
              h('button', { className: 'zw-btn zw-btn-primary', onClick: () => setShowCreate((v) => !v) }, showCreate ? '收起表单' : '+ 新增错题'),
            ),
          ),
          h(
            'div',
            { className: 'zw-row' },
            h(
              'select',
              { className: 'zw-input', value: courseFilter, onChange: (e) => setCourseFilter(e.target.value) },
              h('option', { value: '' }, '全部科目'),
              (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
            ),
            h(
              'select',
              { className: 'zw-input', value: typeFilter, onChange: (e) => setTypeFilter(e.target.value) },
              h('option', { value: '' }, '全部题型'),
              QUESTION_TYPES.map((t) => h('option', { key: t, value: t }, t)),
            ),
            h(
              'select',
              { className: 'zw-input', value: statusFilter, onChange: (e) => setStatusFilter(e.target.value) },
              h('option', { value: '' }, '全部状态'),
              h('option', { value: 'pending' }, '待复盘'),
              h('option', { value: 'reviewing' }, '重做中'),
              h('option', { value: 'mastered' }, '已掌握'),
            ),
            h('input', {
              className: 'zw-input',
              placeholder: '搜索考点 / 原题 / 采分点 / 失分原因…',
              value: keyword,
              onChange: (e) => setKeyword(e.target.value),
              style: { flex: 1, minWidth: 160 },
            }),
          ),
        ),
        showCreate
          ? h(
              'form',
              { className: 'zw-card', onSubmit: handleCreate },
              h('div', { className: 'zw-card-title' }, '新增错题（安全追加至 错题本.md）'),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'select',
                  { className: 'zw-input', value: formCourse, onChange: (e) => setFormCourse(e.target.value) },
                  (courses || []).map((c) => h('option', { key: c.code, value: `${c.code} ${c.name}` }, `${c.code} ${c.name}`)),
                ),
                h(
                  'select',
                  { className: 'zw-input', value: formType, onChange: (e) => setFormType(e.target.value) },
                  QUESTION_TYPES.map((t) => h('option', { key: t, value: t }, t)),
                ),
              ),
              h('input', { className: 'zw-input', placeholder: '考点 / 短标题（如：美学研究对象四说）', value: formTopic, onChange: (e) => setFormTopic(e.target.value), style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 } }),
              h('textarea', { className: 'zw-textarea', rows: 4, placeholder: '原始题目（粘贴完整题干与 A/B/C/D 选项，方便日后重做）', value: formOrigQ, onChange: (e) => setFormOrigQ(e.target.value), style: { marginBottom: 8 } }),
              h('input', { className: 'zw-input', placeholder: '我的答案（错在哪）', value: formMy, onChange: (e) => setFormMy(e.target.value), style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 } }),
              h('textarea', { className: 'zw-textarea', rows: 3, placeholder: '正确答案 / 采分点', value: formStd, onChange: (e) => setFormStd(e.target.value), style: { marginBottom: 8 } }),
              h('input', { className: 'zw-input', placeholder: '失分原因（如：混淆人物 / 漏采分点）', value: formReason, onChange: (e) => setFormReason(e.target.value), style: { width: '100%', boxSizing: 'border-box', marginBottom: 10 } }),
              h('button', { className: 'zw-btn zw-btn-primary', type: 'submit', disabled: busy }, busy ? '保存中…' : '保存错题'),
            )
          : null,
        loadError
          ? h('div', { className: 'zw-error' }, `加载错题失败：${loadError}`, h('button', { className: 'zw-btn', style: { marginLeft: 10 }, onClick: fetchMistakes }, '重试'))
          : loading
            ? h('div', { className: 'zw-card' }, '正在加载错题本…')
            : listData.items.length === 0
              ? h(
                  'div',
                  { className: 'zw-card' },
                  h('div', { className: 'zw-card-title' }, summary.total === 0 ? '还没有错题记录' : '没有符合筛选条件的错题'),
                  summary.total === 0
                    ? h(
                        'div',
                        null,
                        h('p', { className: 'zw-sub', style: { marginBottom: 14 } }, '不用手动抄题！在「模拟测验」或「课程精讲」里答错的题目都能一键收入这里，也可以手动记录平时做错的题。'),
                        h(
                          'div',
                          { className: 'zw-row' },
                          onJumpQuiz ? h('button', { type: 'button', className: 'zw-btn zw-btn-primary', onClick: onJumpQuiz }, '去「模拟测验」做一套小测 →') : null,
                          h('button', { type: 'button', className: 'zw-btn', onClick: () => setShowCreate(true) }, '+ 手动录入第一道错题'),
                        ),
                      )
                    : null,
                )
              : listData.items.map((m) =>
                  h(
                    'div',
                    { key: m.mistakeId, className: 'zw-mistake-item' },
                    h(
                      'div',
                      { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 6 } },
                      h(
                        'div',
                        { className: 'zw-row' },
                        h('span', { className: `zw-pill zw-status-${m.status}` }, STATUS_LABEL[m.status] || m.status),
                        h('span', { className: 'zw-pill' }, m.course),
                        h('span', { className: 'zw-pill' }, m.questionType),
                        h('span', { className: 'zw-sub' }, `${m.date} · 复习 ${m.reviewCount} 次`),
                      ),
                      m.convertedCardId ? h('span', { className: 'zw-pill zw-status-mastered' }, '已转背诵卡') : null,
                    ),
                    h('div', { style: { fontWeight: 600, fontSize: 15, marginBottom: 6 } }, m.topic),
                    m.originalQuestion
                      ? h('div', { className: 'zw-orig-q' }, h('div', { className: 'zw-sub', style: { fontSize: 11.5, marginBottom: 4 } }, '原始题目'), m.originalQuestion)
                      : null,
                    h('div', { className: 'zw-sub', style: { marginBottom: 4 } }, `我的作答：${m.myAnswer}`),
                    h('div', { style: { fontSize: 13.5, lineHeight: 1.5, marginBottom: 4, whiteSpace: 'pre-wrap' } }, `采分点：${m.standardAnswer}`),
                    h('div', { className: 'zw-sub', style: { marginBottom: 10 } }, `失分原因：${m.reason}`),
                    h(
                      'div',
                      { className: 'zw-row' },
                      m.status !== 'reviewing' ? h('button', { className: 'zw-btn', disabled: busy, onClick: () => handleStatus(m.mistakeId, 'reviewing') }, '标为重做中') : null,
                      m.status !== 'mastered'
                        ? h('button', { className: 'zw-btn zw-btn-primary', disabled: busy, onClick: () => handleStatus(m.mistakeId, 'mastered') }, '标为已掌握')
                        : h('button', { className: 'zw-btn', disabled: busy, onClick: () => handleStatus(m.mistakeId, 'pending') }, '退回待复盘'),
                      !m.convertedCardId && !m.courseCode
                        ? h(
                            'select',
                            {
                              className: 'zw-input',
                              value: manualCoursePick[m.mistakeId] || '',
                              onChange: (e) => setManualCoursePick((p) => ({ ...p, [m.mistakeId]: e.target.value })),
                            },
                            h('option', { value: '' }, '选择目标科目…'),
                            (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
                          )
                        : null,
                      !m.convertedCardId
                        ? h('button', { className: 'zw-btn', disabled: busy, onClick: () => handleToCard(m) }, '一键转为背诵卡')
                        : null,
                      h(
                        'button',
                        { className: 'zw-btn zw-btn-primary', disabled: busy || variantLoadingId === m.mistakeId, onClick: () => handleDirectVariant(m) },
                        variantLoadingId === m.mistakeId ? 'AI 正在出变式题…' : 'AI 直接出 2 道变式题',
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'zw-btn',
                          disabled: busy,
                          onClick: () =>
                            setEditingMistake(
                              editingMistake?.mistakeId === m.mistakeId
                                ? null
                                : {
                                    mistakeId: m.mistakeId,
                                    fingerprint: m.fingerprint || '',
                                    course: m.course || '',
                                    questionType: m.questionType || '单选',
                                    topic: m.topic || '',
                                    originalQuestion: m.originalQuestion || '',
                                    myAnswer: m.myAnswer || '',
                                    standardAnswer: m.standardAnswer || '',
                                    reason: m.reason || '',
                                  },
                            ),
                        },
                        editingMistake?.mistakeId === m.mistakeId ? '取消编辑' : '✏️ 编辑',
                      ),
                      confirmDeleteMistakeId === m.mistakeId
                        ? h(
                            'div',
                            { className: 'zw-row', style: { gap: 4 } },
                            h(
                              'button',
                              { type: 'button', className: 'zw-btn zw-btn-danger', disabled: busy, onClick: () => handleDeleteMistake(m) },
                              '确认删除',
                            ),
                            h(
                              'button',
                              { type: 'button', className: 'zw-btn', onClick: () => setConfirmDeleteMistakeId('') },
                              '取消',
                            ),
                          )
                        : h(
                            'button',
                            { type: 'button', className: 'zw-btn', disabled: busy, onClick: () => setConfirmDeleteMistakeId(m.mistakeId) },
                            '🗑 删除',
                          ),
                    ),
                    editingMistake?.mistakeId === m.mistakeId
                      ? h(
                          'form',
                          {
                            onSubmit: handleSaveEditMistake,
                            style: {
                              marginTop: 10,
                              padding: 12,
                              borderRadius: 10,
                              border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))',
                            },
                          },
                          h('div', { style: { fontWeight: 600, fontSize: 13, marginBottom: 8 } }, '行内编辑错题（无损回写 错题本.md，保留状态与复习次数）'),
                          h(
                            'div',
                            { className: 'zw-row', style: { marginBottom: 8 } },
                            h('input', {
                              className: 'zw-input',
                              placeholder: '课程',
                              value: editingMistake.course,
                              onChange: (e) => setEditingMistake((p) => ({ ...p, course: e.target.value })),
                              style: { flex: 1 },
                            }),
                            h(
                              'select',
                              {
                                className: 'zw-input',
                                value: editingMistake.questionType,
                                onChange: (e) => setEditingMistake((p) => ({ ...p, questionType: e.target.value })),
                              },
                              ['单选', '多选', '名词解释', '简答', '论述', '自测'].map((t) => h('option', { key: t, value: t }, t)),
                            ),
                          ),
                          h('input', {
                            className: 'zw-input',
                            placeholder: '题目 / 考点',
                            value: editingMistake.topic,
                            onChange: (e) => setEditingMistake((p) => ({ ...p, topic: e.target.value })),
                            style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 },
                          }),
                          h('textarea', {
                            className: 'zw-textarea',
                            rows: 3,
                            placeholder: '原始题目与选项（可选）',
                            value: editingMistake.originalQuestion,
                            onChange: (e) => setEditingMistake((p) => ({ ...p, originalQuestion: e.target.value })),
                            style: { marginBottom: 8 },
                          }),
                          h('input', {
                            className: 'zw-input',
                            placeholder: '我的错答',
                            value: editingMistake.myAnswer,
                            onChange: (e) => setEditingMistake((p) => ({ ...p, myAnswer: e.target.value })),
                            style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 },
                          }),
                          h('textarea', {
                            className: 'zw-textarea',
                            rows: 3,
                            placeholder: '正确答案 / 采分点',
                            value: editingMistake.standardAnswer,
                            onChange: (e) => setEditingMistake((p) => ({ ...p, standardAnswer: e.target.value })),
                            style: { marginBottom: 8 },
                          }),
                          h('input', {
                            className: 'zw-input',
                            placeholder: '失分原因',
                            value: editingMistake.reason,
                            onChange: (e) => setEditingMistake((p) => ({ ...p, reason: e.target.value })),
                            style: { width: '100%', boxSizing: 'border-box', marginBottom: 8 },
                          }),
                          h(
                            'div',
                            { className: 'zw-row' },
                            h('button', { type: 'submit', className: 'zw-btn zw-btn-primary', disabled: busy }, busy ? '保存中…' : '保存修改'),
                            h('button', { type: 'button', className: 'zw-btn', onClick: () => setEditingMistake(null) }, '取消'),
                          ),
                        )
                      : null,
                    variantMap[m.mistakeId]
                      ? h(
                          'div',
                          { className: 'zw-prompt-box', style: { maxHeight: 'none', marginTop: 10 } },
                          h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '同类变式练习（先独立作答，再逐题展开答案）'),
                          (variantMap[m.mistakeId].items || []).map((vItem, vIdx) =>
                            h(
                              'div',
                              {
                                key: vIdx,
                                style: {
                                  padding: '10px 12px',
                                  borderRadius: 8,
                                  border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.22))',
                                  marginBottom: 8,
                                },
                              },
                              h('div', { style: { fontWeight: 600, marginBottom: 6 } }, vItem.title || `变式题 ${vIdx + 1}`),
                              h('div', { style: { whiteSpace: 'pre-wrap', marginBottom: 8 } }, vItem.question),
                              vItem.answer || vItem.explanation
                                ? h(
                                    'details',
                                    null,
                                    h('summary', { style: { cursor: 'pointer', fontWeight: 600, color: 'var(--zw-accent)' } }, '查看本题参考答案与解析'),
                                    h(
                                      'div',
                                      { style: { marginTop: 6, whiteSpace: 'pre-wrap' } },
                                      vItem.answer ? h('div', { style: { fontWeight: 600, marginBottom: 4 } }, `参考答案：${vItem.answer}`) : null,
                                      vItem.explanation ? h('div', null, `采分点解析：${vItem.explanation}`) : null,
                                    ),
                                  )
                                : null,
                            ),
                          ),
                        )
                      : null,
                  ),
                ),
      )
    }

    function loadExternalScript(src, globalName) {
      if (globalName && window[globalName]) return Promise.resolve(window[globalName])
      return new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${src}"]`)
        if (existing) {
          existing.addEventListener('load', () => resolve(window[globalName]))
          existing.addEventListener('error', () => reject(new Error(`脚本加载失败: ${src}`)))
          return
        }
        const s = document.createElement('script')
        s.src = src
        s.async = true
        s.onload = () => resolve(window[globalName])
        s.onerror = () => reject(new Error(`脚本加载失败: ${src}`))
        document.head.appendChild(s)
      })
    }

    async function compressImageFileToDataUrl(file, maxWidth = 1600) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('读取图片失败'))
        reader.onload = () => {
          const img = new Image()
          img.onerror = () => resolve(String(reader.result))
          img.onload = () => {
            const scale = img.width > maxWidth ? maxWidth / img.width : 1
            const w = Math.round(img.width * scale)
            const hPx = Math.round(img.height * scale)
            const canvas = document.createElement('canvas')
            canvas.width = w
            canvas.height = hPx
            const ctx2d = canvas.getContext('2d')
            ctx2d.drawImage(img, 0, 0, w, hPx)
            resolve(canvas.toDataURL('image/jpeg', 0.86))
          }
          img.src = String(reader.result)
        }
        reader.readAsDataURL(file)
      })
    }

    async function renderPdfPagesToImages(file, startPage, endPage, onProgress) {
      const pdfjsLib = await loadExternalScript('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', 'pdfjsLib')
      if (!pdfjsLib) throw new Error('无法加载 pdf.js（请检查网络）')
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js'
      const buf = await file.arrayBuffer()
      const pdf = await pdfjsLib.getDocument({ data: buf }).promise
      const from = Math.max(1, Math.min(pdf.numPages, Number(startPage) || 1))
      const to = Math.max(from, Math.min(pdf.numPages, Number(endPage) || Math.min(pdf.numPages, from + 4)))
      const pages = []
      for (let p = from; p <= to; p += 1) {
        onProgress(`正在渲染 PDF 第 ${p} / ${to} 页（共 ${pdf.numPages} 页）…`)
        const page = await pdf.getPage(p)
        const viewport = page.getViewport({ scale: 1.8 })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
        pages.push(canvas.toDataURL('image/jpeg', 0.86))
      }
      return pages
    }

    async function runBrowserOcr(imageDataUrls, onProgress) {
      onProgress('正在加载跨平台浏览器 OCR 引擎（首次使用会自动缓存中文识别包）…')
      const Tesseract = await loadExternalScript('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js', 'Tesseract')
      if (!Tesseract) throw new Error('无法加载 Tesseract.js（请检查网络）')
      const worker = await Tesseract.createWorker('chi_sim+eng', 1, {
        logger: (m) => {
          if (m && m.status === 'recognizing text' && typeof m.progress === 'number') {
            onProgress(`OCR 识别中：${Math.round(m.progress * 100)}%`)
          }
        },
      })
      try {
        const chunks = []
        for (let i = 0; i < imageDataUrls.length; i += 1) {
          onProgress(`正在离线识别第 ${i + 1} / ${imageDataUrls.length} 页…`)
          const res = await worker.recognize(imageDataUrls[i])
          const txt = String(res?.data?.text || '').trim()
          if (txt) chunks.push(`<!-- 第 ${i + 1} 页 -->\n${txt}`)
        }
        return chunks.join('\n\n')
      } finally {
        await worker.terminate()
      }
    }

    const KB_DOC_TYPES = [
      ['textbook', '教材'],
      ['handout', '讲义'],
      ['cram', '串讲知识点'],
      ['exam', '真题 / 习题'],
      ['syllabus', '考纲 / 计划'],
      ['other', '其他资料'],
    ]
    const KB_DOC_TYPE_LABEL = Object.fromEntries(KB_DOC_TYPES)

    const tierLabels = { core: '🔥 核心精讲', understand: '📘 理解辨析', skim: '⚡ 知会略讲' }

    function LessonsTab({ courses, initial, weakest, onNotify, onOverviewChanged, onLaunchQuiz }) {
      const [courseCode, setCourse] = useState(initial.courseCode || courses[0]?.code || '')
      const [source, setSource] = useState(initial.source || 'topic')
      const [topic, setTopic] = useState(initial.topic || '')
      const [docId, setDoc] = useState(initial.docId || '')
      const [syllabusDocId, setSyllabus] = useState('')
      const [docs, setDocs] = useState([])
      const [items, setItems] = useState([])
      const [warnings, setWarnings] = useState([])
      const [lesson, setLesson] = useState(null)
      const [index, setIndex] = useState(0)
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [syllabusPreview, setSyllabusPreview] = useState(null)
      const [syllabusLoading, setSyllabusLoading] = useState(false)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const reqSeq = useRef(0)
      const unit = lesson?.units[index]
      const syllabi = docs.filter(d => d.docType === 'syllabus')
      const weak = weakest.filter(t => t.courseCode === courseCode)
      const done = lesson?.units.filter(u => u.completed).length
      const post = (path, body) => apiFetch(path, { method: 'POST', body: JSON.stringify(body) })

      async function run(label, work, { onCommitted } = {}) {
        const seq = ++reqSeq.current
        setBusy(label)
        setError('')
        try {
          const apply = await work()
          onCommitted?.()
          if (seq === reqSeq.current) apply()
        } catch (err) {
          if (seq === reqSeq.current) setError(friendlyAiError(err, '课程精讲'))
        } finally {
          if (seq === reqSeq.current) setBusy('')
        }
      }

      async function handleToggleSyllabusPreview() {
        if (!lesson?.syllabusDocId) return
        if (syllabusPreview && syllabusPreview.docId === lesson.syllabusDocId) {
          setSyllabusPreview(null)
          return
        }
        setSyllabusLoading(true)
        try {
          const res = await apiFetch('/kb/doc?docId=' + encodeURIComponent(lesson.syllabusDocId))
          setSyllabusPreview(res.doc || null)
        } catch (err) {
          onNotify(`读取考纲原文失败：${err.message}`)
        } finally {
          setSyllabusLoading(false)
        }
      }

      function load() {
        const query = '?course=' + encodeURIComponent(courseCode)
        run('读取微课和资料…', async () => {
          const [list, kb] = await Promise.all([apiFetch('/lessons' + query), apiFetch('/kb/docs' + query)])
          return () => {
            setItems(list.items)
            setDocs(kb.items)
            setWarnings([...list.warnings, ...kb.warnings])
          }
        })
      }

      useEffect(() => {
        load()
        return () => { reqSeq.current++; stopSpeech() }
      }, [courseCode])

      function changeCourse(code) {
        if (code === courseCode) return
        reqSeq.current++
        setCourse(code)
        setLesson(null)
        setItems([])
        setWarnings([])
        setDocs([])
        setDoc('')
        setSyllabus('')
        setTopic('')
      }

      function show(next, resume = false) {
        setConfirmDelete(false)
        if (resume) {
          stopSpeech()
          setIndex(Math.max(0, next.units.findIndex(u => !u.completed)))
        }
        setLesson(next)
        const { units, lessonId, title, syllabusAware } = next
        const summary = { lessonId, title, syllabusAware, totalUnits: units.length, completedUnits: units.filter(u => u.completed).length }
        setItems(old => [summary, ...old.filter(i => i.lessonId !== lessonId)])
      }

      function open(id) {
        setConfirmDelete(false)
        if (!id) { stopSpeech(); setLesson(null); return }
        run('打开微课…', async () => {
          const result = await apiFetch('/lessons/detail?lessonId=' + encodeURIComponent(id))
          return () => show(result.lesson, true)
        })
      }

      function generate() {
        setConfirmDelete(false)
        run('正在按考纲编排微课…', async () => {
          const result = await post('/lessons/generate', { courseCode, source, docId, topic, syllabusDocId })
          return () => show(result.lesson, true)
        }, { onCommitted: () => onOverviewChanged?.() })
      }

      function remove() {
        run('正在删除…', async () => {
          await post('/lessons/delete', { lessonId: lesson.lessonId })
          return () => {
            stopSpeech()
            setConfirmDelete(false)
            setItems(old => old.filter(i => i.lessonId !== lesson.lessonId))
            setLesson(null)
          }
        }, { onCommitted: () => onOverviewChanged?.() })
      }

      function submit(path, body, after) {
        const mutatesOverview = path === '/lessons/progress' || path === '/lessons/feynman' || !path.startsWith('/lessons/')
        run('正在处理…', async () => {
          const result = await post(path, path.startsWith('/lessons/')
            ? { lessonId: lesson.lessonId, unitId: unit.unitId, ...body } : body)
          return () => {
            if (result.lesson) show(result.lesson)
            after?.(result)
          }
        }, mutatesOverview ? { onCommitted: () => onOverviewChanged?.() } : undefined)
      }

      function select(label, value, change, options, disabled = !!busy) {
        return h('label', { className: 'zw-row' }, label,
          h('select', { className: 'zw-input', style: { maxWidth: '100%' }, value, disabled, onChange: e => change(e.target.value) },
            options.map(([key, name]) => h('option', { key, value: key }, name))))
      }

      return h('div', { style: { overflowWrap: 'anywhere' } },
        h('div', { className: 'zw-card' },
          h('div', { className: 'zw-card-title' }, '🎓 课程精讲',
            select('科目', courseCode, changeCourse, courses.map(c => [c.code, c.name]), !!busy && busy !== '读取微课和资料…')),
          h('div', { className: 'zw-row' },
            select('开课方式', source, value => { setSource(value); setTopic('') },
              [['topic', '输入考点'], ['kb_doc', '知识库讲义'], ['weakest', '木桶短板']]),
            source === 'kb_doc'
              ? select('讲义', docId, setDoc, [['', '选择文档'], ...docs.map(d => [d.docId, d.title])])
              : source === 'weakest'
                ? select('短板', topic, setTopic, [['', weak.length ? '选择薄弱考点' : '本科暂无短板'], ...weak.map(t => [t.tag, t.tag])])
                : h('input', { className: 'zw-input', placeholder: '例如：优美与崇高的区别', value: topic, maxLength: 2000, disabled: !!busy, onChange: e => setTopic(e.target.value) }),
            select('考纲', syllabusDocId, setSyllabus, [['', '自动匹配最新考纲'], ...syllabi.map(d => [d.docId, d.title])]),
            h('button', { className: 'zw-btn zw-btn-primary', disabled: !!busy || !courseCode || (source === 'kb_doc' ? !docs.some(d => d.docId === docId) : !topic.trim()), onClick: generate }, '生成微课')),
          !busy && h('p', { className: 'zw-sub', style: { marginTop: 8 } }, syllabi.length
            ? `已检测到 ${syllabi.length} 份本地考纲，生成微课时会严格按本地考纲原文划分精讲/略讲深度。`
            : '提示：考纲不会联网抓取。当前科目尚未导入本地考纲，将由 AI 按常见考频预估讲解深度；在「学习资料」导入考纲后可按官方考纲精准分级。'),
          h('div', { className: 'zw-row', style: { marginTop: 12 } },
            select('继续学习', lesson?.lessonId || '', open, [['', '选择已保存的微课'], ...items.map(i =>
              [i.lessonId, i.title + ' · ' + i.completedUnits + '/' + i.totalUnits + (i.syllabusAware ? ' · 已用考纲' : ' · AI预估')])]),
            lesson && (confirmDelete
              ? h('div', { className: 'zw-row', style: { gap: 4 } },
                  h('button', { type: 'button', className: 'zw-btn zw-btn-danger', disabled: !!busy, onClick: remove }, '确认删除'),
                  h('button', { type: 'button', className: 'zw-btn', disabled: !!busy, onClick: () => setConfirmDelete(false) }, '取消'))
              : h('button', { type: 'button', className: 'zw-btn zw-btn-warn', disabled: !!busy, onClick: () => setConfirmDelete(true) }, '删除微课'))),
          h(WarningsBox, { warnings }),
          error && h('div', { className: 'zw-error', role: 'alert' }, error, ' ', h('button', { className: 'zw-btn', onClick: load }, '刷新列表'))),
        busy && h('div', { role: 'status', className: 'zw-sub' }, busy),
        lesson && h('div', { className: 'zw-card' },
          h('div', { className: 'zw-card-title' },
            h('span', null, lesson.title),
            h('div', { className: 'zw-row' },
              lesson.syllabusAware && lesson.syllabusDocId
                ? h('span', { className: 'zw-pill zw-status-mastered' }, '📘 知识来源：本地考纲')
                : h('span', { className: 'zw-pill zw-status-reviewing' }, '⚠️ AI 预估考点 · 未经官方考纲验证'),
              lesson.syllabusAware && lesson.syllabusDocId
                ? h('button', { type: 'button', className: 'zw-btn', disabled: syllabusLoading, onClick: handleToggleSyllabusPreview },
                    syllabusLoading ? '读取中…' : (syllabusPreview && syllabusPreview.docId === lesson.syllabusDocId ? '收起考纲原文' : '查看考纲原文'))
                : null)),
          syllabusPreview && syllabusPreview.docId === lesson.syllabusDocId
            ? h('div', { className: 'zw-prompt-box', style: { marginBottom: 12, maxHeight: 260 } },
                h('div', { style: { fontWeight: 600, marginBottom: 6 } }, `考纲原文：${syllabusPreview.title}`),
                h(RichMarkdownView, { text: syllabusPreview.content || '（考纲内容为空）' }))
            : null,
          h('div', { className: 'zw-flash-a' }, h(RichMarkdownView, { text: lesson.overviewMap })),
          h('div', { className: 'zw-row' }, '已完成 ' + done + '/' + lesson.units.length,
            h('progress', { value: done, max: lesson.units.length, style: { flex: 1, accentColor: 'var(--zw-accent)' } })),
          h('div', { className: 'zw-row', style: { marginTop: 12 } }, lesson.units.map((u, i) =>
            h('button', { key: u.unitId, className: 'zw-btn' + (index === i ? ' zw-btn-primary' : ''), disabled: !!busy,
              onClick: () => { stopSpeech(); setIndex(i); setError('') } },
            (u.completed ? '✓ ' : '') + (i + 1) + '. ' + u.title, h('br'),
            h('span', { className: 'zw-pill' }, tierLabels[u.depthTier] + ' · ' + u.syllabusLevel))))),
        unit && h(LessonUnit, { key: lesson.lessonId + ':' + unit.unitId, lesson, unit, submit, busy: !!busy, onNotify, onLaunchQuiz,
          next: index + 1 < lesson.units.length ? () => { stopSpeech(); setIndex(index + 1) } : null }))
    }

    function LessonUnit({ lesson, unit, submit, busy, onNotify, onLaunchQuiz, next }) {
      const [answer, setAnswer] = useState('')
      const [revealed, reveal] = useState(false)
      const [recorded, setRecorded] = useState(false)
      const [savedNote, setSavedNote] = useState(false)
      const [explanation, setExplanation] = useState('')
      const [question, setQuestion] = useState('')
      const [ttsState, setTtsState] = useState('idle') // idle | playing | paused
      const q = unit.checkQuestion
      const single = q.type === 'single'
      const correct = answer === q.answer
      const button = (label, onClick, disabled = false, primary = false) =>
        h('button', { className: 'zw-btn' + (primary ? ' zw-btn-primary' : ''), disabled: busy || disabled, onClick }, label)
      const row = (...children) => h('div', { className: 'zw-row', style: { marginTop: 10 } }, ...children)
      const area = (placeholder, value, set, locked = false) => h('textarea', {
        className: 'zw-textarea', rows: 3, maxLength: 4000,
        placeholder, value, disabled: busy || locked, onChange: e => set(e.target.value),
      })
      const card = (title, ...children) => h('section', { className: 'zw-card' }, h('div', { className: 'zw-card-title' }, title), ...children)
      const ask = quickAction => submit('/lessons/ask', { quickAction, question }, () => {
        if (quickAction === 'custom') setQuestion('')
      })
      const speak = () => {
        if (ttsState === 'playing') {
          if (activeExternalAudio && !activeExternalAudio.paused) activeExternalAudio.pause()
          else if (window.speechSynthesis?.speaking) window.speechSynthesis.pause()
          setTtsState('paused')
          return
        }
        if (ttsState === 'paused') {
          if (activeExternalAudio && activeExternalAudio.paused) activeExternalAudio.play().catch(() => {})
          else if (window.speechSynthesis?.paused) window.speechSynthesis.resume()
          setTtsState('playing')
          return
        }
        setTtsState('playing')
        speakTextQueue(
          [unit.intuition, ...unit.examPoints, ...unit.contrastTable.map(r => [r.dimension, r.left, r.right].join('，'))].join('。'),
          {
            rate: loadSavedTtsRate(),
            onEnd: () => setTtsState('idle'),
            onError: (msg) => { setTtsState('idle'); onNotify(msg) },
          },
        )
      }
      const handleStopSpeak = () => {
        stopSpeech()
        setTtsState('idle')
      }
      const record = () => submit('/mistakes/create', {
        course: lesson.courseCode + ' ' + lesson.courseName, questionType: single ? '单选' : '简答',
        topic: unit.title, originalQuestion: [q.stem, ...q.options].join('\n'), myAnswer: answer,
        standardAnswer: q.answer, reason: q.explanation,
      }, () => { setRecorded(true); onNotify('已记入错题本') })
      const split = () => submit('/ai/split-cards', {
        courseCode: lesson.courseCode, defaultTag: unit.title, sourceText: unit.examPoints.join('\n'), autoImport: true,
      }, result => onNotify('已入库 ' + result.addedCount + ' 张记忆卡，跳过重复 ' + result.skippedCount + ' 张'))
      const saveNoteToKb = () => {
        const mdLines = [
          `# ${unit.title}`,
          '',
          '## 核心讲解',
          unit.intuition || '',
          '',
          '## 考试采分点',
          ...(unit.examPoints || []).map((p, idx) => `${idx + 1}. ${p}`),
        ]
        if ((unit.contrastTable || []).length > 0) {
          mdLines.push('', '## 易混概念对比', '| 维度 | 概念 A | 概念 B |', '| --- | --- | --- |')
          for (const r of unit.contrastTable) {
            mdLines.push(`| ${r.dimension} | ${r.left} | ${r.right} |`)
          }
        }
        submit('/kb/save', {
          courseCode: lesson.courseCode,
          docType: 'cram',
          title: `微课笔记 · ${unit.title}`,
          content: mdLines.join('\n'),
        }, () => {
          setSavedNote(true)
          onNotify('重点笔记已保存到「学习资料」')
        })
      }

      return h('div', null,
        card(unit.title + ' · 大白话',
          h('div', { className: 'zw-flash-a' }, h(RichMarkdownView, { text: unit.intuition })),
          row(
            button(ttsState === 'playing' ? '⏸ 暂停朗读' : (ttsState === 'paused' ? '▶ 继续朗读' : '🔊 朗读框内精讲'), speak),
            ttsState !== 'idle' && button('停止朗读', handleStopSpeak),
          ),
          h('h4', { style: { marginTop: 16, marginBottom: 8, fontSize: 14, fontWeight: 600 } }, '考试采分点'),
          h('ol', { style: { margin: '0 0 12px', paddingLeft: 20 } },
            unit.examPoints.map((p, i) => h('li', { key: i, style: { marginBottom: 6, lineHeight: 1.7 } }, renderInlineMd(p, `ep-${i}`)))),
          unit.contrastTable.length > 0 && h('div', { style: { overflowX: 'auto', margin: '12px 0', borderRadius: 11, border: '1px solid var(--zw-hairline)' } },
            h('table', { style: { width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 13.5, lineHeight: 1.65 } },
              h('caption', { style: { padding: '8px 12px', fontWeight: 600, textAlign: 'left', background: 'var(--zw-surface-elevated)', borderBottom: '1px solid var(--zw-hairline)' } }, '易混概念对比'),
              h('tbody', null, unit.contrastTable.map((r, i) => h('tr', { key: i, style: { borderBottom: i < unit.contrastTable.length - 1 ? '1px solid var(--zw-hairline)' : 'none' } },
                h('th', { scope: 'row', style: { padding: '8px 12px', width: '20%', fontWeight: 600, background: 'rgba(120,120,128,0.04)', verticalAlign: 'top' } }, renderInlineMd(r.dimension, `ct-d-${i}`)),
                h('td', { style: { padding: '8px 12px', verticalAlign: 'top' } }, renderInlineMd(r.left, `ct-l-${i}`)),
                h('td', { style: { padding: '8px 12px', verticalAlign: 'top' } }, renderInlineMd(r.right, `ct-r-${i}`))))))),
          row(button('✨ 本节采分点一键拆卡入库', split))),
        card('随堂检验', h('div', { style: { marginBottom: 10, lineHeight: 1.65 } }, renderInlineMd(q.stem, 'q-stem')),
          single ? q.options.map((option, i) => {
            const letter = 'ABCDEF'[i]
            return h('label', { key: letter, className: 'zw-block', style: { justifyContent: 'flex-start' } },
              h('input', { type: 'radio', checked: answer === letter, disabled: revealed || busy, onChange: () => setAnswer(letter) }),
              renderInlineMd(/^[A-F][.、:：)）．]/.test(option.trim()) ? option : letter + '. ' + option, `q-opt-${i}`))
          }) : area('写下你的答案', answer, setAnswer, revealed),
          !revealed ? row(button('核对答案', () => reveal(true), !answer.trim())) :
            h('div', null, h('div', { className: 'zw-flash-a' },
              h('div', { style: { fontWeight: 600, marginBottom: 6 } }, (single ? (correct ? '✅ 答对了！' : '❌ 再想一想。') : '请对照采分点自评。') + '参考答案：' + q.answer),
              h(RichMarkdownView, { text: q.explanation })),
            row((!single || !correct) && button(recorded ? '已记入错题本' : '记入错题本', record, recorded),
              button('再练一次', () => { reveal(false); setAnswer('') })))),
        card('费曼复述', h('div', { style: { marginBottom: 8, lineHeight: 1.6 } }, renderInlineMd(unit.feynmanPrompt, 'feynman-p')), area('用自己的话讲一遍', explanation, setExplanation),
          row(button('请 AI 点评', () => submit('/lessons/feynman', { explanation },
            result => onNotify(result.passed ? '复述通过，本节已完成' : '请参考点评再练一次')), !explanation.trim())),
          unit.feynmanFeedback && h('div', { className: 'zw-flash-a', style: { marginTop: 10 } }, h(RichMarkdownView, { text: unit.feynmanFeedback }))),
        card('本节追问',
          unit.qaHistory.map((msg, i) => h('div', { key: i, style: { marginBottom: 10, padding: '8px 12px', borderRadius: 10, background: msg.role === 'user' ? 'var(--zw-accent-soft)' : 'var(--zw-surface-elevated)' } },
            h('div', { style: { fontWeight: 600, fontSize: 12.5, marginBottom: 4 } }, msg.role === 'user' ? '我' : '助教'),
            h(RichMarkdownView, { text: msg.text }))),
          area('还有哪里没弄懂？', question, setQuestion),
          row(button('换个生活例子重讲', () => ask('simpler_example')), button('举道真题考法', () => ask('exam_trick')),
            button('追问', () => ask('custom'), !question.trim(), true))),
        card('本节学完后，下一步怎么巩固？',
          h('div', { className: 'zw-row' },
            button(unit.completed ? '✓ 已完成 · 撤销' : '标记本节完成',
              () => submit('/lessons/progress', { completed: !unit.completed }), false, !unit.completed),
            button('✨ 生成本节记忆卡片', split),
            onLaunchQuiz && button('📝 进行本节 5 题小测', () => onLaunchQuiz({ courseCode: lesson.courseCode, topic: unit.title })),
            button(savedNote ? '✓ 已存为学习资料' : '📄 保存重点到学习资料', saveNoteToKb, savedNote),
            next && button('继续下一节 →', next, false, true))))
    }

    function KnowledgeBaseTab({ onLesson, courses, refreshTick, onNotify, onOverviewChanged }) {
      const [courseFilter, setCourseFilter] = useState('')
      const [docTypeFilter, setDocTypeFilter] = useState('')
      const [keyword, setKeyword] = useState('')
      const [docs, setDocs] = useState([])
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState(false)
      const [progressMsg, setProgressMsg] = useState('')

      // 导入状态
      const [showImport, setShowImport] = useState(false)
      const [impCourse, setImpCourse] = useState(courses?.[0]?.code || '')
      const [impDocType, setImpDocType] = useState('auto')
      const [impTitle, setImpTitle] = useState('')
      const [impMode, setImpMode] = useState('ocr_ai') // ocr_ai | vision | text
      const [impImages, setImpImages] = useState([])
      const [impPdfFile, setImpPdfFile] = useState(null)
      const [pdfStart, setPdfStart] = useState('1')
      const [pdfEnd, setPdfEnd] = useState('5')
      const [impText, setImpText] = useState('')

      // 阅读 / 编辑 / AI 动作状态
      const [activeDoc, setActiveDoc] = useState(null)
      const [editMode, setEditMode] = useState(false)
      const [editContent, setEditContent] = useState('')
      const [aiOutput, setAiOutput] = useState(null)
      const [kbTtsState, setKbTtsState] = useState('idle') // idle | playing | paused
      const [kbTtsRate, setKbTtsRate] = useState(() => loadSavedTtsRate())
      const { available: ttsSupported, zhVoices } = useTtsAvailable()
      const [ttsVoiceUri, setTtsVoiceUri] = useState(() => loadSavedTtsVoice())
      const [showVoiceTip, setShowVoiceTip] = useState(false)

      const stopKbSpeech = useCallback(() => {
        stopSpeech()
        setKbTtsState('idle')
      }, [])

      useEffect(() => () => stopKbSpeech(), [stopKbSpeech])
      useEffect(() => {
        stopKbSpeech()
      }, [activeDoc?.docId, editMode, stopKbSpeech])

      function handleKbSpeak() {
        if (!activeDoc?.content) return
        speakTextQueue(`${activeDoc.title}。${activeDoc.content}`, {
          rate: kbTtsRate,
          onStart: () => setKbTtsState('playing'),
          onEnd: () => setKbTtsState('idle'),
          onError: (msg) => { setKbTtsState('idle'); onNotify(msg) },
        })
      }

      function handleKbPauseResume() {
        if (!ttsSupported) return
        try {
          if (kbTtsState === 'playing') {
            if (activeExternalAudio) activeExternalAudio.pause()
            else if (isTtsSupported()) window.speechSynthesis.pause()
            setKbTtsState('paused')
          } else if (kbTtsState === 'paused') {
            if (activeExternalAudio) void activeExternalAudio.play()
            else if (isTtsSupported()) window.speechSynthesis.resume()
            setKbTtsState('playing')
          }
        } catch {
          stopKbSpeech()
        }
      }

      function handleKbRateChange(val) {
        const next = Number(val)
        setKbTtsRate(next)
        saveTtsRate(next)
        if (kbTtsState !== 'idle' && activeDoc?.content) {
          speakTextQueue(`${activeDoc.title}。${activeDoc.content}`, {
            rate: next,
            onStart: () => setKbTtsState('playing'),
            onEnd: () => setKbTtsState('idle'),
            onError: (msg) => { setKbTtsState('idle'); onNotify(msg) },
          })
        }
      }

      const fetchDocs = useCallback(async () => {
        setLoading(true)
        try {
          const qs = new URLSearchParams()
          if (courseFilter) qs.set('course', courseFilter)
          if (docTypeFilter) qs.set('docType', docTypeFilter)
          if (keyword.trim()) qs.set('q', keyword.trim())
          const res = await apiFetch(`/kb/docs?${qs.toString()}`)
          setDocs(res.items || [])
        } catch (err) {
          onNotify(`加载知识库失败：${err.message}`)
        } finally {
          setLoading(false)
        }
      }, [courseFilter, docTypeFilter, keyword, onNotify])

      useEffect(() => {
        fetchDocs()
      }, [fetchDocs, refreshTick])

      async function openDoc(docId) {
        setBusy(true)
        setAiOutput(null)
        setEditMode(false)
        try {
          const res = await apiFetch(`/kb/doc?docId=${encodeURIComponent(docId)}`)
          setActiveDoc(res.doc)
          setEditContent(res.doc.content)
        } catch (err) {
          onNotify(`打开文档失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleFileSelect(files) {
        const list = Array.from(files || [])
        if (list.length === 0) return
        const first = list[0]
        if (!impTitle.trim() && first.name) {
          setImpTitle(first.name.replace(/\.[^.]+$/, ''))
        }
        if (first.type === 'application/pdf' || first.name.toLowerCase().endsWith('.pdf')) {
          setImpPdfFile(first)
          setImpImages([])
          onNotify(`已选择 PDF：${first.name}，请设置页码范围后点击导入`)
          return
        }
        if (first.name.toLowerCase().endsWith('.md') || first.name.toLowerCase().endsWith('.txt') || first.type.startsWith('text/')) {
          const text = await first.text()
          setImpText(text)
          setImpMode('text')
          setImpPdfFile(null)
          setImpImages([])
          onNotify(`已读取文本文件：${first.name}（${text.length} 字）`)
          return
        }
        const imgs = []
        for (const f of list.slice(0, 8)) {
          if (f.type.startsWith('image/')) {
            imgs.push(await compressImageFileToDataUrl(f))
          }
        }
        setImpPdfFile(null)
        setImpImages((prev) => [...prev, ...imgs].slice(0, 8))
        onNotify(`已添加 ${imgs.length} 张书页照片`)
      }

      async function handlePasteImage(e) {
        const items = Array.from(e.clipboardData?.items || [])
        const imgFiles = items.filter((it) => it.type.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean)
        if (imgFiles.length > 0) {
          e.preventDefault()
          await handleFileSelect(imgFiles)
        }
      }

      async function handleSubmitImport(e) {
        e.preventDefault()
        if (!impTitle.trim()) {
          onNotify('请先填写章节或资料标题')
          return
        }
        setBusy(true)
        setProgressMsg('')
        try {
          if (impMode === 'text') {
            if (!impText.trim()) throw new Error('请先拖入 .md/.txt 文件或粘贴正文内容')
            const res = await apiFetch('/kb/save', {
              method: 'POST',
              body: JSON.stringify({ courseCode: impCourse, docType: impDocType, title: impTitle.trim(), content: impText.trim(), sourceType: 'text' }),
            })
            onNotify(`已保存到本地知识库（分类：${KB_DOC_TYPE_LABEL[res.doc.docType] || res.doc.docType}）`)
            setActiveDoc(res.doc)
            setEditContent(res.doc.content)
          } else {
            let pages = impImages
            let srcType = 'image'
            if (impPdfFile) {
              srcType = 'pdf'
              pages = await renderPdfPagesToImages(impPdfFile, pdfStart, pdfEnd, setProgressMsg)
            }
            if (pages.length === 0) throw new Error('请先选择书页照片、粘贴截图或选择扫描 PDF')

            if (impMode === 'vision') {
              setProgressMsg('正在调用 DSH 视觉模型直接识图…')
              const res = await apiFetch('/kb/ocr-import', {
                method: 'POST',
                body: JSON.stringify({ courseCode: impCourse, docType: impDocType, title: impTitle.trim(), images: pages, sourceType: srcType }),
              })
              onNotify(`AI 视觉识图完成（自动分类：${KB_DOC_TYPE_LABEL[res.doc.docType] || res.doc.docType}）`)
              setActiveDoc(res.doc)
              setEditContent(res.doc.content)
            } else {
              const ocrText = await runBrowserOcr(pages, setProgressMsg)
              if (!ocrText.trim()) throw new Error('未从图片中识别出文字，请确保照片清晰正向')
              setProgressMsg('正在调用 DSH 内置 AI 自动校对错别字并整理 Markdown…')
              const res = await apiFetch('/kb/refine-and-save', {
                method: 'POST',
                body: JSON.stringify({
                  courseCode: impCourse,
                  docType: impDocType,
                  title: impTitle.trim(),
                  rawText: ocrText,
                  sourceType: srcType,
                  useAiRefine: true,
                }),
              })
              onNotify(`入库成功（分类：${KB_DOC_TYPE_LABEL[res.doc.docType] || res.doc.docType}）`)
              setActiveDoc(res.doc)
              setEditContent(res.doc.content)
            }
          }
          setImpTitle('')
          setImpImages([])
          setImpPdfFile(null)
          setImpText('')
          setShowImport(false)
          await fetchDocs()
        } catch (err) {
          onNotify(`导入失败：${err.message}`)
        } finally {
          setBusy(false)
          setProgressMsg('')
        }
      }

      async function handleChangeDocType(nextType) {
        if (!activeDoc || nextType === activeDoc.docType) return
        setBusy(true)
        try {
          const res = await apiFetch('/kb/save', {
            method: 'POST',
            body: JSON.stringify({
              docId: activeDoc.docId,
              courseCode: activeDoc.courseCode,
              docType: nextType,
              title: activeDoc.title,
              content: activeDoc.content,
              sourceType: activeDoc.sourceType,
              tags: activeDoc.tags,
            }),
          })
          setActiveDoc(res.doc)
          onNotify(`已修改分类为「${KB_DOC_TYPE_LABEL[nextType] || nextType}」`)
          await fetchDocs()
        } catch (err) {
          onNotify(`修改分类失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleSaveEdit() {
        if (!activeDoc) return
        setBusy(true)
        try {
          const res = await apiFetch('/kb/save', {
            method: 'POST',
            body: JSON.stringify({
              docId: activeDoc.docId,
              courseCode: activeDoc.courseCode,
              title: activeDoc.title,
              content: editContent,
              sourceType: activeDoc.sourceType,
              tags: activeDoc.tags,
            }),
          })
          setActiveDoc(res.doc)
          setEditMode(false)
          onNotify('知识库文档已保存')
          await fetchDocs()
        } catch (err) {
          onNotify(`保存失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleDeleteDoc(docId) {
        setBusy(true)
        try {
          await apiFetch('/kb/delete', { method: 'POST', body: JSON.stringify({ docId }) })
          if (activeDoc?.docId === docId) setActiveDoc(null)
          onNotify('已删除知识库文档')
          await fetchDocs()
        } catch (err) {
          onNotify(`删除失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleKbAiAction(action) {
        if (!activeDoc) return
        setBusy(true)
        setAiOutput(null)
        try {
          const res = await apiFetch('/kb/ai-action', {
            method: 'POST',
            body: JSON.stringify({ docId: activeDoc.docId, action }),
          })
          if (action === 'split_cards') {
            onNotify(`已从《${activeDoc.title}》拆出 ${res.addedCount} 张原子背诵卡入库（跳过重复 ${res.skippedCount} 张）`)
            await onOverviewChanged()
          } else {
            setAiOutput(res)
            onNotify(action === 'summarize' ? '已提炼本节核心采分点框架' : '已基于本节原文生成 3 道自测题')
          }
        } catch (err) {
          onNotify(`AI 处理失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      return h(
        'div',
        { onPaste: showImport ? handlePasteImage : undefined },
        h(
          'div',
          { className: 'zw-card' },
          h(
            'div',
            { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 8 } },
            h('span', { style: { fontWeight: 600, fontSize: 14 } }, `本地知识库（共 ${docs.length} 份 Markdown 资料 · 存放在 06-资料/）`),
            h('button', { className: 'zw-btn zw-btn-primary', onClick: () => setShowImport((v) => !v) }, showImport ? '收起导入' : '+ 导入教材 / 拍照识图'),
          ),
          h('div', { className: 'zw-sub', style: { marginTop: 8 } }, '隐私说明：所有资料仅保存在你的本地学习区；启用 AI 校对排版时，仅将提取后的文字发送给 DSH 模型。'),
          h(
            'div',
            { className: 'zw-row', style: { marginTop: 10 } },
            h(
              'select',
              { className: 'zw-input', value: courseFilter, onChange: (e) => setCourseFilter(e.target.value) },
              h('option', { value: '' }, '全部科目'),
              (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
            ),
            h(
              'select',
              { className: 'zw-input', value: docTypeFilter, onChange: (e) => setDocTypeFilter(e.target.value) },
              h('option', { value: '' }, '全部资料类型'),
              KB_DOC_TYPES.map(([k, label]) => h('option', { key: k, value: k }, label)),
            ),
            h('input', {
              className: 'zw-input',
              placeholder: '全文关键词搜索本地知识库（如：鲍姆嘉通、风雅颂）…',
              value: keyword,
              onChange: (e) => setKeyword(e.target.value),
              style: { flex: 1, minWidth: 200 },
            }),
          ),
        ),
        showImport
          ? h(
              'form',
              { className: 'zw-card', onSubmit: handleSubmitImport },
              h('div', { className: 'zw-card-title' }, '导入教材到本地知识库（支持照片、扫描 PDF、MD/TXT，全平台通用）'),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'select',
                  { className: 'zw-input', value: impCourse, onChange: (e) => setImpCourse(e.target.value) },
                  (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
                  h('option', { value: '' }, '通用资料'),
                ),
                h(
                  'select',
                  { className: 'zw-input', value: impDocType, onChange: (e) => setImpDocType(e.target.value) },
                  h('option', { value: 'auto' }, '类型：自动识别'),
                  KB_DOC_TYPES.map(([k, label]) => h('option', { key: k, value: k }, label)),
                ),
                h('input', { className: 'zw-input', placeholder: '章节标题（如：第一章·美学学科的确立）', value: impTitle, onChange: (e) => setImpTitle(e.target.value), style: { flex: 1 } }),
              ),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 10 } },
                h(
                  'select',
                  { className: 'zw-input', value: impMode, onChange: (e) => setImpMode(e.target.value) },
                  h('option', { value: 'ocr_ai' }, '推荐：全平台离线 OCR + AI 自动校对排版（Win/Mac 通吃）'),
                  h('option', { value: 'vision' }, '实验：DSH 视觉模型直接看图'),
                  h('option', { value: 'text' }, '纯文本 / Markdown 直接归档'),
                ),
              ),
              impMode === 'text'
                ? h('textarea', {
                    className: 'zw-textarea',
                    rows: 6,
                    placeholder: '粘贴教材/笔记正文，或点击下方选择 .md / .txt 文件…',
                    value: impText,
                    onChange: (e) => setImpText(e.target.value),
                    style: { marginBottom: 8 },
                  })
                : null,
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 10 } },
                h('input', {
                  type: 'file',
                  multiple: true,
                  accept: 'image/*,.pdf,.md,.txt',
                  onChange: (e) => handleFileSelect(e.target.files),
                }),
                h('span', { className: 'zw-sub' }, '提示：也可以直接按 Ctrl+V / Cmd+V 粘贴书页截图（最多 8 张）'),
              ),
              impPdfFile
                ? h(
                    'div',
                    { className: 'zw-row', style: { marginBottom: 10 } },
                    h('span', { className: 'zw-pill' }, `PDF：${impPdfFile.name}`),
                    h('span', { className: 'zw-sub' }, '识别页码：第'),
                    h('input', { className: 'zw-input', type: 'number', min: 1, value: pdfStart, onChange: (e) => setPdfStart(e.target.value), style: { width: 64 } }),
                    h('span', { className: 'zw-sub' }, '页 到 第'),
                    h('input', { className: 'zw-input', type: 'number', min: 1, value: pdfEnd, onChange: (e) => setPdfEnd(e.target.value), style: { width: 64 } }),
                    h('span', { className: 'zw-sub' }, '页（建议单次 ≤ 8 页）'),
                  )
                : null,
              impImages.length > 0
                ? h(
                    'div',
                    { className: 'zw-row', style: { marginBottom: 10 } },
                    impImages.map((src, idx) =>
                      h('img', {
                        key: idx,
                        src,
                        style: { width: 68, height: 68, objectFit: 'cover', borderRadius: 6, border: '1px solid rgba(128,128,128,0.3)' },
                      }),
                    ),
                    h('button', { className: 'zw-btn', type: 'button', onClick: () => setImpImages([]) }, '清空图片'),
                  )
                : null,
              progressMsg ? h('div', { className: 'zw-sub', style: { color: 'var(--zw-accent)', fontWeight: 600, marginBottom: 8 } }, progressMsg) : null,
              h('button', { className: 'zw-btn zw-btn-primary', type: 'submit', disabled: busy }, busy ? '正在识别并写入知识库…' : '开始识别并存入本地知识库'),
            )
          : null,
        activeDoc
          ? h(
              'div',
              { className: 'zw-card' },
              h(
                'div',
                { className: 'zw-card-title' },
                h('span', null, `📖 ${activeDoc.title}`),
                h(
                  'div',
                  { className: 'zw-row' },
                  h(
                    'select',
                    { className: 'zw-input', value: activeDoc.docType || 'other', disabled: busy, onChange: (e) => handleChangeDocType(e.target.value) },
                    KB_DOC_TYPES.map(([k, label]) => h('option', { key: k, value: k }, `类型：${label}`)),
                  ),
                  h('button', { className: 'zw-btn', disabled: busy || editMode || !activeDoc.courseCode,
                    onClick: () => onLesson({ source: 'kb_doc', courseCode: activeDoc.courseCode, docId: activeDoc.docId }) }, '🎓 生成考纲微课精讲'),
                  h('button', { className: 'zw-btn', onClick: () => setEditMode((v) => !v) }, editMode ? '取消编辑' : '编辑原文'),
                  h('button', { className: 'zw-btn', onClick: () => { setActiveDoc(null); setAiOutput(null) } }, '返回列表'),
                ),
              ),
              h('div', { className: 'zw-sub', style: { marginBottom: 10 } }, `本地文件：${activeDoc.relPath} · ${activeDoc.charCount} 字`),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 12 } },
                h('button', { className: 'zw-btn zw-btn-primary', disabled: busy, onClick: () => handleKbAiAction('summarize') }, busy ? '处理中…' : 'AI 提炼采分点框架'),
                h('button', { className: 'zw-btn zw-btn-primary', disabled: busy, onClick: () => handleKbAiAction('split_cards') }, 'AI 拆成原子背诵卡入库'),
                h('button', { className: 'zw-btn', disabled: busy, onClick: () => handleKbAiAction('quiz') }, 'AI 按本节原文出 3 道题'),
                ttsSupported && !editMode
                  ? h(
                      'div',
                      { className: 'zw-row' },
                      kbTtsState === 'idle'
                        ? h('button', { type: 'button', className: 'zw-btn', onClick: handleKbSpeak }, '🔊 朗读本篇')
                        : h('button', { type: 'button', className: 'zw-btn zw-btn-primary', onClick: handleKbPauseResume }, kbTtsState === 'playing' ? '⏸ 暂停朗读' : '▶ 继续朗读'),
                      kbTtsState !== 'idle'
                        ? h('button', { type: 'button', className: 'zw-btn zw-btn-warn', onClick: stopKbSpeech }, '⏹ 停止')
                        : null,
                      h(
                        'select',
                        { className: 'zw-input', value: String(kbTtsRate), title: '朗读语速', onChange: (e) => handleKbRateChange(e.target.value) },
                        TTS_RATES.map((r) => h('option', { key: r, value: String(r) }, `${r}x`)),
                      ),
                    )
                  : null,
              ),
              aiOutput && aiOutput.action === 'summarize'
                ? h('div', { className: 'zw-prompt-box', style: { maxHeight: 'none', marginBottom: 12 } }, aiOutput.summary)
                : null,
              aiOutput && aiOutput.action === 'quiz'
                ? h(
                    'div',
                    { className: 'zw-prompt-box', style: { maxHeight: 'none', marginBottom: 12 } },
                    h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '本节原文自测题（先独立作答，再逐题展开答案）'),
                    (aiOutput.items || []).map((qItem, idx) =>
                      h(
                        'div',
                        { key: idx, style: { padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(128,128,128,0.22)', marginBottom: 8 } },
                        h('div', { style: { fontWeight: 600, marginBottom: 6 } }, qItem.title || `第 ${idx + 1} 题`),
                        h('div', { style: { whiteSpace: 'pre-wrap', marginBottom: 8 } }, qItem.question),
                        qItem.answer || qItem.explanation
                          ? h(
                              'details',
                              null,
                              h('summary', { style: { cursor: 'pointer', fontWeight: 600, color: 'var(--zw-accent)' } }, '查看本题参考答案与解析'),
                              h(
                                'div',
                                { style: { marginTop: 6, whiteSpace: 'pre-wrap' } },
                                qItem.answer ? h('div', { style: { fontWeight: 600, marginBottom: 4 } }, `参考答案：${qItem.answer}`) : null,
                                qItem.explanation ? h('div', null, `采分点解析：${qItem.explanation}`) : null,
                              ),
                            )
                          : null,
                      ),
                    ),
                  )
                : null,
              editMode
                ? h(
                    'div',
                    null,
                    h('textarea', { className: 'zw-textarea', rows: 14, value: editContent, onChange: (e) => setEditContent(e.target.value), style: { marginBottom: 8 } }),
                    h('button', { className: 'zw-btn zw-btn-primary', disabled: busy, onClick: handleSaveEdit }, '保存修改'),
                  )
                : h('div', { className: 'zw-prompt-box', style: { maxHeight: 420 } }, activeDoc.content),
            )
          : loading
            ? h('div', { className: 'zw-card' }, '正在扫描本地知识库…')
            : docs.length === 0
              ? h(
                  'div',
                  { className: 'zw-card' },
                  h('div', { className: 'zw-card-title' }, '还没有导入学习资料'),
                  h('p', { className: 'zw-sub', style: { marginBottom: 14 } }, '支持直接拖入书页照片、粘贴截图、上传扫描 PDF（自动识别图片中的文字）或 Markdown 笔记。优先导入考试大纲，后续「课程精讲」会自动按考纲重点分级讲解。'),
                  h('button', { type: 'button', className: 'zw-btn zw-btn-primary', onClick: () => setShowImport(true) }, '+ 导入我的第一份学习资料'),
                )
              : docs.map((d) =>
                  h(
                    'div',
                    { key: d.docId, className: 'zw-mistake-item' },
                    h(
                      'div',
                      { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 6 } },
                      h(
                        'div',
                        { className: 'zw-row' },
                        h('strong', { style: { fontSize: 15, cursor: 'pointer' }, onClick: () => openDoc(d.docId) }, d.title),
                        h('span', { className: 'zw-pill', style: { background: 'var(--zw-accent-soft)', color: 'var(--zw-accent)', fontWeight: 600 } }, KB_DOC_TYPE_LABEL[d.docType] || '其他资料'),
                        d.courseCode ? h('span', { className: 'zw-pill' }, d.courseCode) : null,
                        h('span', { className: 'zw-pill' }, `${d.charCount} 字`),
                      ),
                      h(
                        'div',
                        { className: 'zw-row' },
                        h('button', { className: 'zw-btn zw-btn-primary', onClick: () => openDoc(d.docId) }, '打开阅读 / AI 出题拆卡'),
                        h('button', { className: 'zw-btn', disabled: busy, onClick: () => handleDeleteDoc(d.docId) }, '删除'),
                      ),
                    ),
                    h('div', { className: 'zw-sub' }, d.snippet || d.relPath),
                  ),
                ),
      )
    }

    // DSH 客户端独立加载，规则与 quiz-engine.js 的 extractOptionLetterFromText 同步。
    const OPTION_PREFIX = /^([A-F])[.、．:：)）\s]/i
    function extractOptionLetter(optText, idx) {
      const m = String(optText || '').trim().match(OPTION_PREFIX)
      if (m) return m[1].toUpperCase()
      return idx < 6 ? String.fromCharCode(65 + idx) : ''
    }

    function normalizeClientLetters(raw) {
      const letters = String(raw || '').toUpperCase().match(/[A-F]/g) || []
      return [...new Set(letters)].sort().join('')
    }

    const QUIZ_DRAFT_KEY = 'study-workbench:quiz-draft'

    function loadQuizDraft() {
      try {
        const raw = window.sessionStorage.getItem(QUIZ_DRAFT_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw)
        if (parsed && parsed.paper && Array.isArray(parsed.paper.items) && parsed.paper.items.length > 0 && parsed.attemptId) {
          return parsed
        }
      } catch {
        // ignore
      }
      return null
    }

    function saveQuizDraft(draft) {
      try {
        if (!draft) window.sessionStorage.removeItem(QUIZ_DRAFT_KEY)
        else window.sessionStorage.setItem(QUIZ_DRAFT_KEY, JSON.stringify(draft))
      } catch {
        // ignore
      }
    }

    function roundHalf(v) {
      return Math.round(Number(v) * 2) / 2
    }

    function ExamPaperLibraryCard({ courses, defaultCourseCode, refreshTick, busy: parentBusy, onStartExamPaper, onJumpKb, onNotify }) {
      const [filterCourse, setFilterCourse] = useState('')
      const [papers, setPapers] = useState([])
      const [warnings, setWarnings] = useState([])
      const [loading, setLoading] = useState(true)
      const [importMode, setImportMode] = useState('') // '' | 'kb' | 'paste'
      const [parseCourse, setParseCourse] = useState(defaultCourseCode || courses?.[0]?.code || '')
      const [kbDocs, setKbDocs] = useState([])
      const [kbDocId, setKbDocId] = useState('')
      const [pasteTitle, setPasteTitle] = useState('')
      const [pasteYear, setPasteYear] = useState('')
      const [pasteText, setPasteText] = useState('')
      const [parsing, setParsing] = useState(false)
      const [saving, setSaving] = useState(false)
      const [draftPaper, setDraftPaper] = useState(null)
      const [needOverwrite, setNeedOverwrite] = useState(false)
      const [confirmDeleteId, setConfirmDeleteId] = useState('')
      const fileInputRef = useRef(null)
      const listReqSeqRef = useRef(0)
      const kbReqSeqRef = useRef(0)
      const parseReqSeqRef = useRef(0)
      const draftVersionRef = useRef(0)

      const replaceDraft = useCallback((next) => {
        draftVersionRef.current += 1
        setNeedOverwrite(false)
        setDraftPaper(next)
      }, [])

      const fetchPapers = useCallback(async () => {
        const reqSeq = ++listReqSeqRef.current
        setLoading(true)
        try {
          const qs = filterCourse ? `?course=${encodeURIComponent(filterCourse)}` : ''
          const res = await apiFetch(`/exam-papers${qs}`)
          if (reqSeq !== listReqSeqRef.current) return
          setPapers(res.items || [])
          setWarnings(res.warnings || [])
        } catch (err) {
          if (reqSeq !== listReqSeqRef.current) return
          onNotify(`加载真题原卷库失败：${err.message}`)
        } finally {
          if (reqSeq === listReqSeqRef.current) setLoading(false)
        }
      }, [filterCourse, onNotify])

      useEffect(() => {
        fetchPapers()
      }, [fetchPapers, refreshTick])

      useEffect(() => {
        if (importMode !== 'kb' || !parseCourse) return
        const reqSeq = ++kbReqSeqRef.current
        setKbDocId('')
        setKbDocs([])
        apiFetch(`/kb/docs?course=${encodeURIComponent(parseCourse)}`)
          .then((res) => {
            if (reqSeq !== kbReqSeqRef.current) return
            const list = res.items || []
            setKbDocs(list)
            setKbDocId(list.find((d) => d.docType === 'exam')?.docId || list[0]?.docId || '')
          })
          .catch(() => {
            if (reqSeq === kbReqSeqRef.current) setKbDocs([])
          })
      }, [importMode, parseCourse])

      async function handleParseFromKb() {
        if (!kbDocId || parsing) return
        const reqSeq = ++parseReqSeqRef.current
        const baseDraftVer = draftVersionRef.current
        setParsing(true)
        try {
          const res = await apiFetch('/exam-papers/parse', {
            method: 'POST',
            body: JSON.stringify({ source: 'kb_doc', docId: kbDocId, courseCode: parseCourse }),
          })
          if (reqSeq !== parseReqSeqRef.current || baseDraftVer !== draftVersionRef.current) return
          replaceDraft(res.draftPaper)
          setImportMode('')
          onNotify(`已解析出 ${res.draftPaper.items.length} 道题目${res.truncated ? '（原文超长已截断前 24000 字）' : ''}，请预览确认后入库`)
        } catch (err) {
          if (reqSeq === parseReqSeqRef.current) onNotify(`AI 解析真题失败：${err.message}`)
        } finally {
          if (reqSeq === parseReqSeqRef.current) setParsing(false)
        }
      }

      async function handleParseFromPaste() {
        if (!pasteText.trim() || !parseCourse || parsing) return
        const reqSeq = ++parseReqSeqRef.current
        const baseDraftVer = draftVersionRef.current
        setParsing(true)
        try {
          const res = await apiFetch('/exam-papers/parse', {
            method: 'POST',
            body: JSON.stringify({
              source: 'pasted_text',
              courseCode: parseCourse,
              title: pasteTitle.trim() || undefined,
              year: pasteYear.trim() || undefined,
              rawText: pasteText.trim(),
            }),
          })
          if (reqSeq !== parseReqSeqRef.current || baseDraftVer !== draftVersionRef.current) return
          replaceDraft(res.draftPaper)
          setImportMode('')
          onNotify(`已解析出 ${res.draftPaper.items.length} 道题目，请预览确认后入库`)
        } catch (err) {
          if (reqSeq === parseReqSeqRef.current) onNotify(`AI 解析真题失败：${err.message}`)
        } finally {
          if (reqSeq === parseReqSeqRef.current) setParsing(false)
        }
      }

      function handleImportJsonFile(e) {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        if (file.size > 2 * 1024 * 1024) {
          onNotify('真题 JSON 文件超过 2 MB 上限')
          return
        }
        const readSeq = ++parseReqSeqRef.current
        const reader = new FileReader()
        reader.onload = () => {
          if (readSeq !== parseReqSeqRef.current) return
          try {
            const parsed = JSON.parse(String(reader.result || ''))
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.items) || parsed.items.length === 0) {
              throw new Error('缺少有效的 items 题目数组')
            }
            if (parsed.items.length > 80) {
              throw new Error('单套真题卷最多包含 80 道题目')
            }
            const cleanItems = parsed.items.map((it, idx) => {
              if (!it || typeof it !== 'object' || Array.isArray(it)) {
                throw new Error(`第 ${idx + 1} 题不是合法对象`)
              }
              return {
                id: typeof it.id === 'string' && it.id.trim() ? it.id.trim() : `q_${idx + 1}`,
                section: typeof it.section === 'string' ? it.section : '',
                type: typeof it.type === 'string' ? it.type : 'short',
                tag: typeof it.tag === 'string' ? it.tag : (typeof it.topic === 'string' ? it.topic : '真题考点'),
                score: typeof it.score === 'number' && Number.isFinite(it.score) ? it.score : 2,
                stem: typeof it.stem === 'string' ? it.stem : '',
                options: Array.isArray(it.options) ? it.options.map((o) => String(o ?? '')) : [],
                answer: typeof it.answer === 'string' ? it.answer : '',
                explanation: typeof it.explanation === 'string' ? it.explanation : '',
              }
            })
            // P1-07: 白名单构筑草稿，绝不透传外部 _needOverwrite 等内部字段
            replaceDraft({
              schemaVersion: 1,
              ...(typeof parsed.paperId === 'string' && parsed.paperId.trim() ? { paperId: parsed.paperId.trim() } : {}),
              title: typeof parsed.title === 'string' ? parsed.title : '导入的真题卷',
              courseCode: typeof parsed.courseCode === 'string' && parsed.courseCode.trim() ? parsed.courseCode.trim() : (parseCourse || courses?.[0]?.code || ''),
              year: typeof parsed.year === 'string' ? parsed.year : '',
              durationMinutes: Number.isInteger(parsed.durationMinutes) ? parsed.durationMinutes : 120,
              sourceType: 'json_import',
              items: cleanItems,
              parseWarnings: [],
            })
            onNotify(`已读取 ${cleanItems.length} 道真题，请预览并确认入库`)
          } catch (err) {
            onNotify(`解析真题 JSON 失败：${err.message}`)
          }
        }
        reader.readAsText(file, 'utf-8')
      }

      async function handleSaveDraft(overwrite = false) {
        if (!draftPaper || saving) return
        if (!draftPaper.items || draftPaper.items.length === 0) {
          onNotify('真题卷至少需要保留 1 道题目')
          return
        }
        const myDraftVer = draftVersionRef.current
        setSaving(true)
        try {
          const { parseWarnings: _pw, ...cleanPaper } = draftPaper
          const res = await apiFetch('/exam-papers/save', {
            method: 'POST',
            body: JSON.stringify({ paper: cleanPaper, overwrite }),
          })
          if (draftVersionRef.current === myDraftVer) {
            replaceDraft(null)
            setPasteText('')
          }
          onNotify(`真题卷「${res.paper.title}」已入库（共 ${res.paper.items.length} 题，满分 ${res.paper.totalScore} 分）`)
          await fetchPapers()
        } catch (err) {
          if (draftVersionRef.current !== myDraftVer) return
          if (err.code === 'PAPER_EXISTS' && !overwrite) {
            onNotify('同 ID 真题卷已存在，可再次点击「覆盖入库」')
            setNeedOverwrite(true)
          } else {
            onNotify(`保存真题卷失败：${err.message}`)
          }
        } finally {
          setSaving(false)
        }
      }

      async function handleExportPaperJson(paperId) {
        try {
          const res = await apiFetch(`/exam-papers/detail?paperId=${encodeURIComponent(paperId)}`)
          const safe = String(res.paper.title || paperId).replace(/[\\/:*?"<>|]/g, '_')
          downloadJson(res.paper, `${safe}.exam-paper.json`)
          onNotify('已导出标准真题卷 JSON')
        } catch (err) {
          onNotify(`导出真题卷失败：${err.message}`)
        }
      }

      async function handleDeletePaper(paperId) {
        try {
          await apiFetch('/exam-papers/delete', { method: 'POST', body: JSON.stringify({ paperId }) })
          setConfirmDeleteId('')
          onNotify('已删除该真题原卷')
          await fetchPapers()
        } catch (err) {
          onNotify(`删除真题卷失败：${err.message}`)
        }
      }

      return h(
        'div',
        { className: 'zw-card' },
        h(
          'div',
          { className: 'zw-card-title' },
          h('span', null, `📚 整套真题原卷库（${papers.length} 套 · 支持原卷实考 / 二刷对比 / 标准 JSON 导入导出）`),
        ),
        h(WarningsBox, { warnings }),
        h(
          'div',
          { className: 'zw-row', style: { marginBottom: 10, justifyContent: 'space-between' } },
          h(
            'div',
            { className: 'zw-row' },
            h(
              'select',
              { className: 'zw-input', value: filterCourse, onChange: (e) => setFilterCourse(e.target.value) },
              h('option', { value: '' }, '全部科目'),
              (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
            ),
            h('button', { type: 'button', className: `zw-btn ${importMode === 'kb' ? 'zw-btn-primary' : ''}`, onClick: () => setImportMode((m) => (m === 'kb' ? '' : 'kb')) }, '从知识库真题解析'),
            h('button', { type: 'button', className: `zw-btn ${importMode === 'paste' ? 'zw-btn-primary' : ''}`, onClick: () => setImportMode((m) => (m === 'paste' ? '' : 'paste')) }, '粘贴纯文本解析'),
            h('button', { type: 'button', className: 'zw-btn', onClick: () => fileInputRef.current?.click() }, '导入 JSON 卷'),
            h('input', { ref: fileInputRef, type: 'file', accept: '.json,application/json', style: { display: 'none' }, onChange: handleImportJsonFile }),
          ),
          onJumpKb
            ? h('button', { type: 'button', className: 'zw-btn', onClick: onJumpKb }, '📄 上传 PDF / 照片 / 扫描件（去知识库 OCR）')
            : null,
        ),
        importMode === 'kb'
          ? h(
              'div',
              { className: 'zw-prompt-box', style: { maxHeight: 'none', marginBottom: 12 } },
              h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '选择本地知识库文档，AI 提取为结构化真题原卷（先预览再入库）'),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'select',
                  { className: 'zw-input', value: parseCourse, onChange: (e) => setParseCourse(e.target.value) },
                  (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
                ),
                kbDocs.length === 0
                  ? h('span', { className: 'zw-sub', style: { color: '#d97706' } }, '该科目知识库暂无文档，请先点右上角去知识库上传 PDF / 照片 / 扫描件')
                  : h(
                      'select',
                      { className: 'zw-input', value: kbDocId, onChange: (e) => setKbDocId(e.target.value), style: { flex: 1 } },
                      kbDocs.map((d) => h('option', { key: d.docId, value: d.docId }, `${d.docType === 'exam' ? '[真题] ' : ''}${d.title}（${d.charCount} 字）`)),
                    ),
              ),
              h(
                'div',
                { className: 'zw-row' },
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: parsing || !kbDocId, onClick: handleParseFromKb }, parsing ? 'AI 正在拆解整套真题…' : '✨ 开始 AI 解析真题'),
                h('button', { type: 'button', className: 'zw-btn', onClick: () => { parseReqSeqRef.current += 1; setParsing(false); setImportMode('') } }, '取消'),
              ),
            )
          : null,
        importMode === 'paste'
          ? h(
              'div',
              { className: 'zw-prompt-box', style: { maxHeight: 'none', marginBottom: 12 } },
              h('div', { style: { fontWeight: 600, marginBottom: 8 } }, '粘贴整套真题纯文本，AI 提取为结构化原卷（先预览再入库）'),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'select',
                  { className: 'zw-input', value: parseCourse, onChange: (e) => setParseCourse(e.target.value) },
                  (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
                ),
                h('input', { className: 'zw-input', placeholder: '试卷标题（可选，如 2024年4月美学真题）', value: pasteTitle, onChange: (e) => setPasteTitle(e.target.value), style: { flex: 1 } }),
                h('input', { className: 'zw-input', placeholder: '年份/考期（如 2024.04）', value: pasteYear, onChange: (e) => setPasteYear(e.target.value), style: { width: 140 } }),
              ),
              h('textarea', {
                className: 'zw-textarea',
                rows: 6,
                placeholder: '将真题题干、选项与参考答案粘贴至此（支持最多 24000 字）…',
                value: pasteText,
                onChange: (e) => setPasteText(e.target.value),
                style: { marginBottom: 8 },
              }),
              h(
                'div',
                { className: 'zw-row' },
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: parsing || pasteText.trim().length < 30, onClick: handleParseFromPaste }, parsing ? 'AI 正在拆解整套真题…' : '✨ 开始 AI 解析真题'),
                h('button', { type: 'button', className: 'zw-btn', onClick: () => { parseReqSeqRef.current += 1; setParsing(false); setImportMode('') } }, '取消'),
              ),
            )
          : null,
        draftPaper
          ? h(
              'div',
              { className: 'zw-prompt-box', style: { maxHeight: 'none', marginBottom: 12, borderColor: 'var(--zw-accent)' } },
              h('div', { style: { fontWeight: 600, marginBottom: 8 } }, `待确认真题草案（共 ${draftPaper.items?.length || 0} 题 · 可逐题微调题干/分值/答案或移除异常题目后入库）`),
              Array.isArray(draftPaper.parseWarnings) && draftPaper.parseWarnings.length > 0
                ? h(WarningsBox, { warnings: draftPaper.parseWarnings })
                : null,
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'select',
                  { className: 'zw-input', value: draftPaper.courseCode || '', onChange: (e) => setDraftPaper((p) => ({ ...p, courseCode: e.target.value })) },
                  (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
                ),
                h('input', {
                  className: 'zw-input',
                  placeholder: '试卷标题',
                  value: draftPaper.title || '',
                  onChange: (e) => setDraftPaper((p) => ({ ...p, title: e.target.value })),
                  style: { flex: 1 },
                }),
                h('input', {
                  className: 'zw-input',
                  placeholder: '年份',
                  value: draftPaper.year || '',
                  onChange: (e) => setDraftPaper((p) => ({ ...p, year: e.target.value })),
                  style: { width: 100 },
                }),
                h('input', {
                  className: 'zw-input',
                  type: 'number',
                  min: 5,
                  max: 300,
                  title: '建议考试时长（分钟）',
                  value: draftPaper.durationMinutes ?? 120,
                  onChange: (e) => setDraftPaper((p) => ({ ...p, durationMinutes: Math.max(5, Math.min(300, parseInt(e.target.value, 10) || 120)) })),
                  style: { width: 90 },
                }),
              ),
              h(
                'div',
                { style: { maxHeight: 280, overflowY: 'auto', marginBottom: 10 } },
                (draftPaper.items || []).map((it, idx) =>
                  h(
                    'div',
                    {
                      key: it.id || idx,
                      className: 'zw-weak-row',
                      style: { flexDirection: 'column', alignItems: 'stretch', padding: '8px', gap: 6 },
                    },
                    h(
                      'div',
                      { className: 'zw-row', style: { justifyContent: 'space-between' } },
                      h('strong', { style: { fontSize: 12.5 } }, `第 ${idx + 1} 题（${it.type}）`),
                      h(
                        'div',
                        { className: 'zw-row', style: { gap: 6 } },
                        h('input', {
                          className: 'zw-input',
                          type: 'number',
                          step: '0.5',
                          min: '0.5',
                          max: '50',
                          title: '分值',
                          value: it.score ?? 2,
                          onChange: (e) => {
                            const val = Math.max(0.5, Math.min(50, Number(e.target.value) || 2))
                            setDraftPaper((p) => ({
                              ...p,
                              items: (p.items || []).map((item, i) => (i === idx ? { ...item, score: val } : item)),
                            }))
                          },
                          style: { width: 64, padding: '3px 6px', fontSize: 12 },
                        }),
                        h('input', {
                          className: 'zw-input',
                          placeholder: '参考答案',
                          value: it.answer || '',
                          onChange: (e) =>
                            setDraftPaper((p) => ({
                              ...p,
                              items: (p.items || []).map((item, i) => (i === idx ? { ...item, answer: e.target.value } : item)),
                            })),
                          style: { width: 140, padding: '3px 6px', fontSize: 12 },
                        }),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'zw-btn',
                            style: { padding: '2px 8px', fontSize: 11.5 },
                            onClick: () =>
                              setDraftPaper((p) => ({
                                ...p,
                                items: (p.items || []).filter((_, i) => i !== idx),
                              })),
                          },
                          '移除',
                        ),
                      ),
                    ),
                    h('input', {
                      className: 'zw-input',
                      placeholder: '题干',
                      value: it.stem || '',
                      onChange: (e) =>
                        setDraftPaper((p) => ({
                          ...p,
                          items: (p.items || []).map((item, i) => (i === idx ? { ...item, stem: e.target.value } : item)),
                        })),
                      style: { width: '100%', boxSizing: 'border-box', padding: '4px 8px', fontSize: 12.5 },
                    }),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'zw-row' },
                h(
                  'button',
                  { type: 'button', className: 'zw-btn zw-btn-primary', disabled: saving, onClick: () => handleSaveDraft(needOverwrite) },
                  saving ? '入库中…' : needOverwrite ? '覆盖入库' : '✅ 确认入库',
                ),
                h('button', { type: 'button', className: 'zw-btn', onClick: () => replaceDraft(null) }, '取消'),
              ),
            )
          : null,
        loading
          ? h('div', { className: 'zw-sub' }, '正在加载真题原卷库…')
          : papers.length === 0
            ? h('p', { className: 'zw-sub', style: { margin: 0 } }, '还没有已入库的整套真题原卷。你可以先在「本地知识库」上传 PDF / 照片 / 扫描真题并 OCR 识别，或直接粘贴纯文本 / 导入标准 JSON 卷。')
            : papers.map((p) =>
                h(
                  'div',
                  { key: p.paperId, className: 'zw-weak-row', style: { justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 } },
                  h(
                    'div',
                    { className: 'zw-row', style: { flexWrap: 'wrap' } },
                    h('span', { className: 'zw-pill' }, `${p.courseCode} ${p.courseName}`),
                    p.year ? h('span', { className: 'zw-pill' }, p.year) : null,
                    h('strong', null, p.title),
                    h('span', { className: 'zw-sub' }, `${p.itemCount} 题 · 满分 ${p.totalScore} 分 · ${p.durationMinutes} 分钟`),
                    p.attemptCount > 0
                      ? h('span', { className: `zw-pill zw-score-${scoreToneClass(p.lastAccuracyPct ?? 0)}` }, `已刷 ${p.attemptCount} 次 · 最近 ${p.lastAccuracyPct}% / 最高 ${p.bestAccuracyPct}%`)
                      : h('span', { className: 'zw-pill' }, '未作答'),
                  ),
                  h(
                    'div',
                    { className: 'zw-row' },
                    h(
                      'button',
                      { type: 'button', className: 'zw-btn zw-btn-primary', disabled: parentBusy, onClick: () => onStartExamPaper(p.paperId, p.durationMinutes) },
                      '🚀 整卷实考',
                    ),
                    h('button', { type: 'button', className: 'zw-btn', onClick: () => handleExportPaperJson(p.paperId) }, '导出 JSON'),
                    confirmDeleteId === p.paperId
                      ? h(
                          'div',
                          { className: 'zw-row', style: { gap: 4 } },
                          h('button', { type: 'button', className: 'zw-btn zw-btn-danger', onClick: () => handleDeletePaper(p.paperId) }, '确认删除'),
                          h('button', { type: 'button', className: 'zw-btn', onClick: () => setConfirmDeleteId('') }, '取消'),
                        )
                      : h('button', { type: 'button', className: 'zw-btn', onClick: () => setConfirmDeleteId(p.paperId) }, '删除'),
                  ),
                ),
              ),
      )
    }

    function MockExamTab({ courses, quizWrongImportMode, quizSeed, refreshTick, onNotify, onOverviewChanged, onJumpKb }) {
      const savedDraft = useRef(loadQuizDraft())
      const [phase, setPhase] = useState(() => (savedDraft.current ? 'taking' : 'setup')) // setup | taking | review
      const [courseCode, setCourseCode] = useState(savedDraft.current?.paper?.courseCode || courses?.[0]?.code || '')
      const [source, setSource] = useState(savedDraft.current?.paper?.source || 'local_cards')
      const [preset, setPreset] = useState('quick5')
      const [focusTopic, setFocusTopic] = useState('')

      useEffect(() => {
        if (!quizSeed || !quizSeed.seq) return
        if (quizSeed.courseCode) setCourseCode(quizSeed.courseCode)
        setFocusTopic(String(quizSeed.topic || ''))
        setSource('ai_course')
        setPreset('quick5')
        setPhase('setup')
      }, [quizSeed?.seq])
      const [localCount, setLocalCount] = useState('5')
      const [timeLimitMin, setTimeLimitMin] = useState('0')
      const [kbDocs, setKbDocs] = useState([])
      const [kbDocsLoading, setKbDocsLoading] = useState(false)
      const [selectedDocId, setSelectedDocId] = useState('')
      const [syncCards, setSyncCards] = useState(savedDraft.current ? Boolean(savedDraft.current.syncCards) : true)
      const [recordFocus, setRecordFocus] = useState(savedDraft.current ? Boolean(savedDraft.current.recordFocus) : true)
      const [history, setHistory] = useState([])
      const [busy, setBusy] = useState(false)

      // 作答状态
      const [paper, setPaper] = useState(savedDraft.current?.paper || null)
      const [attemptId, setAttemptId] = useState(savedDraft.current?.attemptId || '')
      const [currentIdx, setCurrentIdx] = useState(savedDraft.current?.currentIdx || 0)
      const [answers, setAnswers] = useState(savedDraft.current?.answers || {})
      const [flagged, setFlagged] = useState(savedDraft.current?.flagged || {})
      const [startedAtMs, setStartedAtMs] = useState(savedDraft.current?.startedAtMs || 0)
      const [deadlineMs, setDeadlineMs] = useState(savedDraft.current?.deadlineMs || 0)
      const [nowMs, setNowMs] = useState(Date.now())

      // 结算与批改状态
      const [subjectiveGrades, setSubjectiveGrades] = useState({})
      const [gradingAi, setGradingAi] = useState(false)
      const [finalResult, setFinalResult] = useState(null)
      const [completeError, setCompleteError] = useState('')
      const [selectedWrongIds, setSelectedWrongIds] = useState({})
      const [wrongReasons, setWrongReasons] = useState({})
      const [importingWrong, setImportingWrong] = useState(false)
      const [manualImportedDone, setManualImportedDone] = useState(false)
      const [failedImportMsg, setFailedImportMsg] = useState('')

      const activeAttemptRef = useRef(savedDraft.current?.attemptId || '')
      const gradeReqSeqRef = useRef(0)
      const importReqSeqRef = useRef(0)
      const autoSubmittedRef = useRef(false)

      const fetchHistory = useCallback(async () => {
        try {
          const res = await apiFetch('/quiz/history')
          setHistory(res.items || [])
        } catch {
          // ignore
        }
      }, [])

      useEffect(() => {
        fetchHistory()
      }, [fetchHistory, refreshTick])

      // 切换科目或来源时立即清空文档列表并禁止组卷（解决 P1-08）
      useEffect(() => {
        if (source !== 'ai_kb' && source !== 'ai_exam_mimic') {
          setKbDocs([])
          setSelectedDocId('')
          setKbDocsLoading(false)
          return
        }
        let cancelled = false
        setKbDocs([])
        setSelectedDocId('')
        setKbDocsLoading(true)
        const qs = new URLSearchParams()
        if (courseCode) qs.set('course', courseCode)
        if (source === 'ai_exam_mimic') qs.set('docType', 'exam')
        apiFetch(`/kb/docs?${qs.toString()}`)
          .then((res) => {
            if (cancelled) return
            const list = [...(res.items || [])]
            setKbDocs(list)
            setSelectedDocId(list[0]?.docId || '')
          })
          .catch(() => {
            if (!cancelled) {
              setKbDocs([])
              setSelectedDocId('')
            }
          })
          .finally(() => {
            if (!cancelled) setKbDocsLoading(false)
          })
        return () => { cancelled = true }
      }, [source, courseCode])

      // 保存作答草稿，切 Tab 不丢失（解决 P1-09）
      useEffect(() => {
        if (phase === 'taking' && paper && attemptId) {
          saveQuizDraft({ paper, attemptId, currentIdx, answers, flagged, startedAtMs, deadlineMs, syncCards, recordFocus })
        }
      }, [phase, paper, attemptId, currentIdx, answers, flagged, startedAtMs, deadlineMs, syncCards, recordFocus])

      useEffect(() => {
        if (phase !== 'taking' || !startedAtMs) return undefined
        const id = setInterval(() => setNowMs(Date.now()), 500)
        return () => clearInterval(id)
      }, [phase, startedAtMs])

      const elapsedSec = startedAtMs ? Math.max(0, Math.floor((nowMs - startedAtMs) / 1000)) : 0
      const remainingSec = deadlineMs > 0 ? Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)) : null

      const finalizeQuiz = useCallback(
        async (nextSubjGrades, targetPaper = paper, targetAttemptId = attemptId) => {
          if (!targetPaper || !targetAttemptId || busy) return
          const myAttempt = targetAttemptId
          setBusy(true)
          setCompleteError('')
          try {
            const actualDurationSec = startedAtMs ? Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)) : elapsedSec
            const res = await apiFetch('/quiz/complete', {
              method: 'POST',
              body: JSON.stringify({
                attemptId: myAttempt,
                paper: targetPaper,
                answers,
                subjectiveGrades: nextSubjGrades,
                durationSec: actualDurationSec,
                recordFocus,
                syncCards: targetPaper.source === 'local_cards' ? syncCards : false,
              }),
            })
            if (activeAttemptRef.current !== myAttempt) return
            saveQuizDraft(null)
            setFinalResult(res)
            const sel = {}
            const reasons = {}
            for (const wi of res.wrongItems || []) {
              sel[wi.id] = true
              reasons[wi.id] = wi.mistakePayload.reason
            }
            setSelectedWrongIds(sel)
            setWrongReasons(reasons)
            await fetchHistory()
            await onOverviewChanged()
            if (res.autoImported) {
              onNotify(`测验已结算（得分率 ${res.session.accuracyPct}%），自动入库 ${res.autoImported.addedCount} 道错题`)
            } else {
              onNotify(`测验已结算（得分率 ${res.session.accuracyPct}%）`)
            }
          } catch (err) {
            if (activeAttemptRef.current !== myAttempt) return
            setCompleteError(err.message)
            onNotify(`结算失败：${err.message}`)
          } finally {
            setBusy(false)
          }
        },
        [paper, attemptId, busy, startedAtMs, elapsedSec, answers, recordFocus, syncCards, fetchHistory, onOverviewChanged, onNotify],
      )

      const handleSubmitPaper = useCallback(async () => {
        if (!paper) return
        const hasSubjective = paper.items.some((it) => it.type === 'term' || it.type === 'short')
        saveQuizDraft(null)
        setPhase('review')
        if (!hasSubjective) {
          await finalizeQuiz({}, paper, attemptId)
        }
      }, [paper, attemptId, finalizeQuiz])

      // 倒计时自然归零自动单次交卷（解决 P1-09）
      useEffect(() => {
        if (phase === 'taking' && deadlineMs > 0 && remainingSec === 0 && !autoSubmittedRef.current) {
          autoSubmittedRef.current = true
          onNotify('倒计时已到，已自动交卷！')
          void handleSubmitPaper()
        }
      }, [phase, deadlineMs, remainingSec, onNotify, handleSubmitPaper])

      function resetToSetup() {
        activeAttemptRef.current = ''
        gradeReqSeqRef.current += 1
        importReqSeqRef.current += 1
        autoSubmittedRef.current = false
        saveQuizDraft(null)
        setPaper(null)
        setAttemptId('')
        setFinalResult(null)
        setCompleteError('')
        setManualImportedDone(false)
        setFailedImportMsg('')
        setPhase('setup')
      }

      async function handleGeneratePaper() {
        if (!courseCode || busy || kbDocsLoading) return
        if ((source === 'ai_kb' || source === 'ai_exam_mimic') && !selectedDocId) {
          onNotify(source === 'ai_exam_mimic' ? '请先在「本地知识库」上传或标注一份「真题 / 习题」资料' : '请先在「本地知识库」导入对应科目的资料')
          return
        }
        setBusy(true)
        try {
          const payload = {
            source,
            courseCode,
            preset,
            count: Number(localCount) || 5,
            docId: selectedDocId || undefined,
            topic: source === 'ai_course' && focusTopic.trim() ? focusTopic.trim() : undefined,
          }
          const res = await apiFetch('/quiz/generate', { method: 'POST', body: JSON.stringify(payload) })
          const nextAttemptId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
          const now = Date.now()
          const limitMins = timeLimitMin === 'auto'
            ? Number(res.paper?.durationMinutes) || 0
            : Number(timeLimitMin) || 0
          activeAttemptRef.current = nextAttemptId
          gradeReqSeqRef.current += 1
          importReqSeqRef.current += 1
          autoSubmittedRef.current = false
          setPaper(res.paper)
          setAttemptId(nextAttemptId)
          setCurrentIdx(0)
          setAnswers({})
          setFlagged({})
          setSubjectiveGrades({})
          setFinalResult(null)
          setCompleteError('')
          setSelectedWrongIds({})
          setWrongReasons({})
          setManualImportedDone(false)
          setFailedImportMsg('')
          setStartedAtMs(now)
          setDeadlineMs(limitMins > 0 ? now + limitMins * 60 * 1000 : 0)
          setNowMs(now)
          setPhase('taking')
          onNotify(`已生成 ${res.paper.items.length} 道模拟题（满分 ${res.paper.totalScore} 分）`)
        } catch (err) {
          onNotify(`组卷失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleStartExamPaper(examPaperId, paperDurationMin = 0) {
        if (!examPaperId || busy) return
        setBusy(true)
        try {
          const res = await apiFetch('/quiz/generate', {
            method: 'POST',
            body: JSON.stringify({ source: 'exam_paper', examPaperId }),
          })
          const nextAttemptId = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
          const now = Date.now()
          const chosenLimit = Number(timeLimitMin) > 0 ? Number(timeLimitMin) : Number(paperDurationMin) || 0
          activeAttemptRef.current = nextAttemptId
          gradeReqSeqRef.current += 1
          importReqSeqRef.current += 1
          autoSubmittedRef.current = false
          setPaper(res.paper)
          setAttemptId(nextAttemptId)
          setCurrentIdx(0)
          setAnswers({})
          setFlagged({})
          setSubjectiveGrades({})
          setFinalResult(null)
          setCompleteError('')
          setSelectedWrongIds({})
          setWrongReasons({})
          setManualImportedDone(false)
          setFailedImportMsg('')
          setStartedAtMs(now)
          setDeadlineMs(chosenLimit > 0 ? now + chosenLimit * 60 * 1000 : 0)
          setNowMs(now)
          setPhase('taking')
          onNotify(`已开启整套真题实考：${res.paper.title}（${res.paper.items.length} 题，满分 ${res.paper.totalScore} 分）`)
        } catch (err) {
          onNotify(`启动真题实考失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      function toggleOption(qItem, letter) {
        setAnswers((prev) => {
          if (qItem.type === 'single') {
            return { ...prev, [qItem.id]: letter }
          }
          const cur = normalizeClientLetters(prev[qItem.id] || '')
          const set = new Set(cur.split('').filter(Boolean))
          if (set.has(letter)) set.delete(letter)
          else set.add(letter)
          return { ...prev, [qItem.id]: [...set].sort().join('') }
        })
      }

      async function handleAiGradeSubjective() {
        if (!paper || gradingAi || finalResult) return
        const subjItems = paper.items
          .filter((it) => it.type === 'term' || it.type === 'short')
          .map((it) => ({
            id: it.id,
            type: it.type,
            stem: it.stem,
            standardAnswer: it.answer,
            userAnswer: String(answers[it.id] || ''),
            maxScore: it.score || 10,
          }))
        if (subjItems.length === 0) return
        const myAttempt = activeAttemptRef.current
        const mySeq = ++gradeReqSeqRef.current
        setGradingAi(true)
        try {
          // P1-01: 大卷主观题超过 15 道自动分批批改，避免触碰单次上限与超时
          const BATCH_SIZE = 15
          const next = { ...subjectiveGrades }
          for (let start = 0; start < subjItems.length; start += BATCH_SIZE) {
            const chunk = subjItems.slice(start, start + BATCH_SIZE)
            const res = await apiFetch('/quiz/grade-subjective', {
              method: 'POST',
              body: JSON.stringify({ courseCode: paper.courseCode, items: chunk }),
            })
            if (activeAttemptRef.current !== myAttempt || gradeReqSeqRef.current !== mySeq) return
            for (const g of res.grades || []) {
              next[g.id] = g
            }
          }
          setSubjectiveGrades(next)
          onNotify(`AI 已按采分点批改 ${subjItems.length} 道主观题，核对无误后点击「确认定稿并结算」`)
        } catch (err) {
          if (activeAttemptRef.current !== myAttempt || gradeReqSeqRef.current !== mySeq) return
          onNotify(`AI 批改失败（可改用下方对照自评）：${err.message}`)
        } finally {
          if (gradeReqSeqRef.current === mySeq) setGradingAi(false)
        }
      }

      async function handleManualImportMistakes() {
        if (!finalResult || importingWrong) return
        const chosen = (finalResult.wrongItems || []).filter((wi) => selectedWrongIds[wi.id])
        const toImport = chosen.map((wi) => ({
          ...wi.mistakePayload,
          reason: (wrongReasons[wi.id] || wi.mistakePayload.reason || '模拟测验答错').trim(),
        }))
        if (toImport.length === 0) {
          onNotify('请至少勾选 1 道错题')
          return
        }
        const myAttempt = activeAttemptRef.current
        const mySeq = ++importReqSeqRef.current
        setImportingWrong(true)
        setFailedImportMsg('')
        try {
          const res = await apiFetch('/quiz/import-mistakes', {
            method: 'POST',
            body: JSON.stringify({
              courseCode: paper?.courseCode,
              sessionId: finalResult.session?.sessionId,
              items: toImport,
            }),
          })
          if (activeAttemptRef.current !== myAttempt || importReqSeqRef.current !== mySeq) return
          await fetchHistory()
          await onOverviewChanged()
          if (res.failedCount > 0) {
            const failedIdxSet = new Set((res.failedItems || []).map((f) => f.index))
            const nextSel = {}
            chosen.forEach((wi, idx) => {
              if (failedIdxSet.has(idx)) nextSel[wi.id] = true
            })
            setSelectedWrongIds(nextSel)
            setFailedImportMsg(`已写入 ${res.addedCount} 道，重复跳过 ${res.skippedCount} 道，失败 ${res.failedCount} 道（已保留失败项可重试）`)
            onNotify(`部分写入失败：成功 ${res.addedCount}，失败 ${res.failedCount}`)
          } else {
            setManualImportedDone(true)
            onNotify(`已写入 ${res.addedCount} 道错题${res.skippedCount > 0 ? `，重复跳过 ${res.skippedCount} 道` : ''}`)
          }
        } catch (err) {
          if (activeAttemptRef.current !== myAttempt || importReqSeqRef.current !== mySeq) return
          setFailedImportMsg(`错题入库失败：${err.message}`)
          onNotify(`错题入库失败：${err.message}`)
        } finally {
          if (importReqSeqRef.current === mySeq) setImportingWrong(false)
        }
      }

      async function handleSavePaperToLibrary() {
        if (!paper || busy) return
        setBusy(true)
        try {
          const res = await apiFetch('/exam-papers/save', {
            method: 'POST',
            body: JSON.stringify({
              paper: {
                schemaVersion: 1,
                title: paper.title,
                courseCode: paper.courseCode,
                courseName: paper.courseName,
                year: new Date().toISOString().slice(0, 7).replace('-', '.'),
                durationMinutes: Number(paper.durationMinutes) || 90,
                sourceType: 'json_import',
                items: paper.items.map((it) => ({
                  id: it.id,
                  section: it.section || undefined,
                  type: it.type,
                  tag: it.tag || '综合考点',
                  score: it.score,
                  stem: it.stem,
                  options: Array.isArray(it.options) ? it.options : [],
                  answer: it.answer,
                  explanation: it.explanation || '',
                })),
              },
            }),
          })
          onNotify(`已将「${res.paper.title}」存入真题/模拟卷库，随时可二刷或导出 A4 打印`)
          await onOverviewChanged()
        } catch (err) {
          onNotify(`存入卷库失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleExportPrint(mode) {
        if (!paper) return
        // 在用户点击同步时机尝试打开预览窗，避免异步 fetch 后被浏览器/WebView 拦截弹窗
        const popup = window.open('', '_blank')
        try {
          const res = await fetch(`${API}/quiz/export`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              paper,
              answers,
              gradedItems: finalResult?.gradedItems || [],
              mode,
            }),
          })
          if (!res.ok) {
            if (popup && !popup.closed) popup.close()
            onNotify('生成打印试卷失败')
            return
          }
          const html = await res.text()
          if (popup && !popup.closed) {
            popup.document.open()
            popup.document.write(html)
            popup.document.close()
            return
          }
          // 嵌入式 WebView 拦截弹窗时优雅降级为直接下载 A4 可打印 HTML 文件
          const blob = new Blob([html], { type: 'text/html; charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          const safeName = String(paper.title || '模拟测验试卷').replace(/[\\/:*?"<>|]/g, '_')
          a.href = url
          a.download = `${safeName}-${mode === 'answer' ? '答案解析' : '空白卷'}-A4.html`
          document.body.appendChild(a)
          a.click()
          a.remove()
          setTimeout(() => URL.revokeObjectURL(url), 10000)
          onNotify('已下载 A4 仿真试卷 HTML，用浏览器打开按 Cmd/Ctrl+P 即可打印或存 PDF')
        } catch (err) {
          if (popup && !popup.closed) popup.close()
          onNotify(`导出打印卷失败：${err.message}`)
        }
      }

      const displaySec = remainingSec !== null ? remainingSec : elapsedSec
      const mm = String(Math.floor(displaySec / 60)).padStart(2, '0')
      const ss = String(displaySec % 60).padStart(2, '0')

      if (phase === 'setup') {
        return h(
          'div',
          null,
          h(
            'div',
            { className: 'zw-card' },
            h(
              'div',
              { className: 'zw-card-title' },
              h('span', null, '沉浸式模拟测验（支持 AI 组卷 / 仿照真题卷 / 离线抽考 + A4 试卷打印）'),
              h('span', { className: 'zw-pill' }, `错题入库策略：${quizWrongImportMode === 'auto' ? '判错自动入库' : '结算页确认后入库'}`),
            ),
            h(
              'div',
              { className: 'zw-row', style: { marginBottom: 10 } },
              h(
                'select',
                { className: 'zw-input', value: courseCode, onChange: (e) => { setCourseCode(e.target.value); setFocusTopic('') } },
                (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
              ),
              h(
                'select',
                { className: 'zw-input', value: source, onChange: (e) => setSource(e.target.value) },
                h('option', { value: 'local_cards' }, '离线 · 从背诵卡抽考（优先木桶短板）'),
                h('option', { value: 'local_mistakes' }, '离线 · 未掌握错题回炉重做卷'),
                h('option', { value: 'ai_weakest' }, 'AI · 专攻木桶最弱考点出卷'),
                h('option', { value: 'ai_course' }, 'AI · 按科目考纲全真出卷'),
                h('option', { value: 'ai_exam_mimic' }, 'AI · 仿照知识库真题卷出新题'),
                h('option', { value: 'ai_kb' }, 'AI · 严格依据知识库讲义出卷'),
              ),
              source.startsWith('ai_')
                ? h(
                    'select',
                    { className: 'zw-input', value: preset, onChange: (e) => setPreset(e.target.value) },
                    h('option', { value: 'quick5' }, '快速 5 题（3单选+1多选+1简答）'),
                    h('option', { value: 'objective5' }, '客观冲刺 5 题（3单选+2多选）'),
                    h('option', { value: 'full8' }, '全真小卷 8 题（4单+2多+1名解+1简答）'),
                    h('option', { value: 'full20' }, '全真模拟大卷 20 题（12单+4多+2名解+2简答 · 90分钟）'),
                    h('option', { value: 'exam28' }, '自考标准全真卷 28 题（15单+5多+4名解+4简答 · 150分钟）'),
                  )
                : h(
                    'select',
                    { className: 'zw-input', value: localCount, onChange: (e) => setLocalCount(e.target.value) },
                    ['3', '5', '8', '10'].map((n) => h('option', { key: n, value: n }, `抽取 ${n} 题`)),
                  ),
              h(
                'select',
                { className: 'zw-input', value: timeLimitMin, title: '计时方式', onChange: (e) => setTimeLimitMin(e.target.value) },
                h('option', { value: '0' }, '计时：不限时'),
                h('option', { value: 'auto' }, '计时：跟随大卷建议时长'),
                h('option', { value: '10' }, '倒计时：10 分钟'),
                h('option', { value: '15' }, '倒计时：15 分钟'),
                h('option', { value: '30' }, '倒计时：30 分钟'),
              ),
            ),
            source === 'ai_course'
              ? h(
                  'div',
                  { className: 'zw-row', style: { marginBottom: 10 } },
                  h('span', { className: 'zw-sub', style: { marginTop: 0, whiteSpace: 'nowrap' } }, '限定本节/知识点（可选）：'),
                  h('input', {
                    className: 'zw-input',
                    style: { flex: 1 },
                    value: focusTopic,
                    placeholder: '留空则按整门科目考纲出卷；填知识点（如：极限）则专攻该知识点',
                    onChange: (e) => setFocusTopic(e.target.value),
                  }),
                  focusTopic
                    ? h('button', { type: 'button', className: 'zw-btn', onClick: () => setFocusTopic('') }, '清空')
                    : null,
                )
              : null,
            source === 'ai_kb' || source === 'ai_exam_mimic'
              ? h(
                  'div',
                  { className: 'zw-row', style: { marginBottom: 10 } },
                  h('span', { className: 'zw-sub' }, source === 'ai_exam_mimic' ? '选择作为仿照模板的真题卷：' : '选择命题依据文档：'),
                  kbDocsLoading
                    ? h('span', { className: 'zw-sub' }, '正在加载知识库文档…')
                    : kbDocs.length === 0
                      ? h('span', { className: 'zw-sub', style: { color: '#d97706' } }, source === 'ai_exam_mimic' ? '该科目暂无「真题 / 习题」分类文档，请先在本地知识库上传或修改资料分类' : '该科目知识库暂无文档，请先到「本地知识库」导入讲义')
                      : h(
                          'select',
                          { className: 'zw-input', value: selectedDocId, onChange: (e) => setSelectedDocId(e.target.value), style: { flex: 1 } },
                          kbDocs.map((d) => h('option', { key: d.docId, value: d.docId }, `${d.docType === 'exam' ? '[真题] ' : ''}${d.title}（${d.charCount} 字）`)),
                        ),
                )
              : null,
            h(
              'div',
              { className: 'zw-row', style: { marginBottom: 12 } },
              source === 'local_cards'
                ? h(
                    'label',
                    { className: 'zw-row', style: { fontSize: 13, cursor: 'pointer' } },
                    h('input', { type: 'checkbox', checked: syncCards, onChange: (e) => setSyncCards(e.target.checked) }),
                    '交卷同步更新背诵卡 SM-2 / FSRS 进度',
                  )
                : null,
              h(
                'label',
                { className: 'zw-row', style: { fontSize: 13, cursor: 'pointer' } },
                h('input', { type: 'checkbox', checked: recordFocus, onChange: (e) => setRecordFocus(e.target.checked) }),
                '交卷自动计入今日专注时长',
              ),
            ),
            h(
              'button',
              { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy || kbDocsLoading, onClick: handleGeneratePaper },
              busy ? '正在组卷中…' : '开始模拟测验',
            ),
          ),
          h(ExamPaperLibraryCard, {
            courses,
            defaultCourseCode: courseCode,
            refreshTick,
            busy,
            onStartExamPaper: handleStartExamPaper,
            onJumpKb,
            onNotify,
          }),
          h(
            'div',
            { className: 'zw-card' },
            h('div', { className: 'zw-card-title' }, `最近测验记录（${history.length} 场）`),
            history.length === 0
              ? h('p', { className: 'zw-sub', style: { margin: 0 } }, '还没有模拟测验记录，开始第一场小测吧。')
              : history.slice(0, 10).map((s) =>
                  h(
                    'div',
                    { key: s.sessionId, className: 'zw-weak-row' },
                    h(
                      'div',
                      { className: 'zw-row' },
                      h('span', { className: `zw-pill zw-score-${scoreToneClass(s.accuracyPct)}` }, `${s.accuracyPct}%`),
                      h('strong', null, s.title),
                      h('span', { className: 'zw-sub' }, `${s.date} · ${s.earnedScore}/${s.totalScore} 分 · 错 ${s.wrongCount} 题 · 入库 ${s.importedMistakesCount || 0} 题 · 用时 ${Math.max(1, Math.round((s.durationSec || 0) / 60))} 分钟`),
                    ),
                  ),
                ),
          ),
        )
      }

      if (phase === 'taking' && paper) {
        const curQ = paper.items[currentIdx]
        const curAns = answers[curQ.id] || ''
        const typeLabel = curQ.type === 'single' ? '单选题' : curQ.type === 'multiple' ? '多选题' : curQ.type === 'term' ? '名词解释' : '简答题'
        return h(
          'div',
          null,
          h(
            'div',
            { className: 'zw-card' },
            h(
              'div',
              { className: 'zw-card-title' },
              h('span', null, `${paper.title}（第 ${currentIdx + 1} / ${paper.items.length} 题）`),
              h(
                'div',
                { className: 'zw-row' },
                h('span', { className: `zw-pill ${remainingSec !== null && remainingSec <= 60 ? 'zw-score-weak' : ''}` }, `${remainingSec !== null ? '⏳ 剩余 ' : '⏱ '}${mm}:${ss}`),
                paper.source !== 'exam_paper'
                  ? h('button', { type: 'button', className: 'zw-btn', disabled: busy, onClick: handleSavePaperToLibrary }, '💾 存入卷库')
                  : null,
                h('button', { type: 'button', className: 'zw-btn', onClick: () => handleExportPrint('paper') }, '🖨 打印空白 A4 卷'),
                h('button', { type: 'button', className: 'zw-btn', onClick: resetToSetup }, '放弃返回'),
              ),
            ),
            h(
              'div',
              { className: 'zw-quiz-nav' },
              paper.items.map((it, idx) => {
                const isAns = Boolean(String(answers[it.id] || '').trim())
                const cls = idx === currentIdx ? 'current' : flagged[it.id] ? 'flagged' : isAns ? 'answered' : ''
                return h('button', { key: it.id, type: 'button', className: `zw-quiz-num ${cls}`, onClick: () => setCurrentIdx(idx) }, String(idx + 1))
              }),
            ),
            h(
              'div',
              { className: 'zw-flashcard', style: { marginBottom: 12 } },
              h(
                'div',
                { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 8 } },
                h(
                  'div',
                  { className: 'zw-row' },
                  h('span', { className: 'zw-pill' }, `${typeLabel} · ${curQ.score} 分`),
                  h('span', { className: 'zw-pill' }, curQ.tag || '综合考点'),
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    className: `zw-btn ${flagged[curQ.id] ? 'zw-btn-warn' : ''}`,
                    onClick: () => setFlagged((prev) => ({ ...prev, [curQ.id]: !prev[curQ.id] })),
                  },
                  flagged[curQ.id] ? '⚑ 已标不确定' : '⚐ 标记不确定',
                ),
              ),
              h('div', { className: 'zw-flash-q', style: { whiteSpace: 'pre-wrap' } }, `${currentIdx + 1}. ${curQ.stem}`),
              curQ.type === 'single' || curQ.type === 'multiple'
                ? h(
                    'div',
                    null,
                    (curQ.options || []).map((opt, oIdx) => {
                      const letter = extractOptionLetter(opt, oIdx)
                      const isSel = normalizeClientLetters(curAns).includes(letter)
                      return h(
                        'button',
                        {
                          key: letter,
                          type: 'button',
                          className: `zw-quiz-opt ${isSel ? 'selected' : ''}`,
                          onClick: () => toggleOption(curQ, letter),
                        },
                        opt,
                      )
                    }),
                  )
                : h('textarea', {
                    className: 'zw-textarea',
                    rows: 6,
                    placeholder: '在此输入你的作答要点（交卷后可一键 AI 按采分点批改或对照参考答案自评）…',
                    value: curAns,
                    onChange: (e) => setAnswers((prev) => ({ ...prev, [curQ.id]: e.target.value })),
                  }),
            ),
            h(
              'div',
              { className: 'zw-row', style: { justifyContent: 'space-between' } },
              h(
                'button',
                { type: 'button', className: 'zw-btn', disabled: currentIdx === 0, onClick: () => setCurrentIdx((i) => Math.max(0, i - 1)) },
                '← 上一题',
              ),
              h(
                'div',
                { className: 'zw-row' },
                currentIdx < paper.items.length - 1
                  ? h('button', { type: 'button', className: 'zw-btn zw-btn-primary', onClick: () => setCurrentIdx((i) => i + 1) }, '下一题 →')
                  : null,
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy, onClick: handleSubmitPaper }, '交卷判分'),
              ),
            ),
          ),
        )
      }

      // phase === 'review'
      const objList = (paper?.items || []).filter((it) => it.type === 'single' || it.type === 'multiple')
      const subjList = (paper?.items || []).filter((it) => it.type === 'term' || it.type === 'short')
      const objEarned = roundHalf(
        objList.reduce((sum, it) => {
          const ok = normalizeClientLetters(answers[it.id] || '') === normalizeClientLetters(it.answer)
          return sum + (ok ? Number(it.score || 2) : 0)
        }, 0),
      )
      const objTotal = roundHalf(objList.reduce((sum, it) => sum + Number(it.score || 2), 0))
      const objCorrectCount = objList.filter((it) => normalizeClientLetters(answers[it.id] || '') === normalizeClientLetters(it.answer)).length
      const allSubjGraded = subjList.every((it) => Boolean(subjectiveGrades[it.id]))
      const gradedById = Object.fromEntries((finalResult?.gradedItems || []).map((g) => [g.id, g]))

      return h(
        'div',
        null,
        h(
          'div',
          { className: 'zw-card' },
          h(
            'div',
            { className: 'zw-card-title' },
            h('span', null, `${paper?.title || '模拟测验'} · 交卷结算`),
            h(
              'div',
              { className: 'zw-row' },
              paper?.source !== 'exam_paper'
                ? h('button', { type: 'button', className: 'zw-btn', disabled: busy, onClick: handleSavePaperToLibrary }, '💾 存入卷库')
                : null,
              h('button', { type: 'button', className: 'zw-btn', onClick: () => handleExportPrint('paper') }, '🖨 打印空白卷（A4）'),
              h('button', { type: 'button', className: 'zw-btn', onClick: () => handleExportPrint('answer') }, '🖨 打印答案解析卷（A4）'),
              h('button', { type: 'button', className: 'zw-btn', onClick: resetToSetup }, '再来一套'),
            ),
          ),
          finalResult
            ? h(
                'div',
                { className: 'zw-grid' },
                h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, `${finalResult.session.earnedScore} / ${finalResult.session.totalScore}`), h('div', { className: 'zw-kpi-label' }, `总得分（正确率 ${finalResult.session.accuracyPct}%）`)),
                h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, `${finalResult.wrongItems.length} 题`), h('div', { className: 'zw-kpi-label' }, `待巩固错题 · 用时 ${Math.max(1, Math.round((finalResult.session.durationSec || 0) / 60))} 分钟`)),
                h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, `${finalResult.syncedCardsCount || 0} 张`), h('div', { className: 'zw-kpi-label' }, '已联动更新背诵卡进度')),
              )
            : subjList.length === 0
              ? h(
                  'div',
                  { className: completeError ? 'zw-error' : 'zw-warn-box' },
                  h('div', { style: { fontWeight: 600, marginBottom: 6 } }, completeError ? `客观卷结算失败：${completeError}` : `客观题即时得分：${objEarned} / ${objTotal} 分（正确 ${objCorrectCount} / ${objList.length} 题），正在保存结算记录…`),
                  completeError
                    ? h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy, onClick: () => finalizeQuiz({}, paper, attemptId) }, '重试结算')
                    : null,
                )
              : h(
                  'div',
                  { className: 'zw-warn-box' },
                  objList.length > 0
                    ? h('div', { style: { marginBottom: 6, fontWeight: 700 } }, `客观题即时得分：${objEarned} / ${objTotal} 分（正确 ${objCorrectCount} / ${objList.length} 题）`)
                    : null,
                  h('div', { style: { marginBottom: 8 } }, '本卷含主观题，请先「一键 AI 按采分点批改」或逐题对照自评，再点击「确认定稿并结算」（AI 评分仅供参考，请结合标准采分点自行核对）。'),
                  completeError ? h('div', { style: { color: '#ef4444', marginBottom: 8 } }, `结算失败：${completeError}`) : null,
                  h(
                    'div',
                    { className: 'zw-row' },
                    h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: gradingAi || busy, onClick: handleAiGradeSubjective }, gradingAi ? 'AI 批改中…' : '✨ 一键 AI 按采分点批改主观题'),
                    h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy || gradingAi || !allSubjGraded, onClick: () => finalizeQuiz(subjectiveGrades, paper, attemptId) }, busy ? '结算中…' : allSubjGraded ? '确认定稿并结算' : `还有 ${subjList.filter((it) => !subjectiveGrades[it.id]).length} 道主观题待评`),
                  ),
                ),
        ),
        finalResult && finalResult.wrongItems.length > 0
          ? h(
              'div',
              { className: 'zw-card' },
              h('div', { className: 'zw-card-title' }, '错题入库闭环'),
              finalResult.autoImported
                ? h(
                    'div',
                    { className: 'zw-sub', style: { color: finalResult.autoImported.failedCount > 0 ? '#d97706' : '#10b981', fontWeight: 600 } },
                    `已按你的设置自动入库 ${finalResult.autoImported.addedCount} 道错题${finalResult.autoImported.skippedCount > 0 ? `，重复跳过 ${finalResult.autoImported.skippedCount} 道` : ''}${finalResult.autoImported.failedCount > 0 ? `，失败 ${finalResult.autoImported.failedCount} 道` : ''}。`,
                  )
                : manualImportedDone
                  ? h('div', { className: 'zw-sub', style: { color: '#10b981', fontWeight: 600 } }, '选中的错题已写入 错题本.md，可前往「错题本」Tab 复盘。')
                  : h(
                      'div',
                      null,
                      failedImportMsg ? h('div', { className: 'zw-warn-box', style: { marginBottom: 8 } }, failedImportMsg) : null,
                      finalResult.wrongItems.map((wi) =>
                        h(
                          'div',
                          { key: wi.id, className: 'zw-weak-row' },
                          h(
                            'label',
                            { className: 'zw-row', style: { flex: 1, cursor: 'pointer' } },
                            h('input', {
                              type: 'checkbox',
                              checked: Boolean(selectedWrongIds[wi.id]),
                              onChange: (e) => setSelectedWrongIds((prev) => ({ ...prev, [wi.id]: e.target.checked })),
                            }),
                            h('strong', null, wi.mistakePayload.topic),
                          ),
                          h('input', {
                            className: 'zw-input',
                            style: { width: 220 },
                            placeholder: '失分原因（可微调）',
                            value: wrongReasons[wi.id] ?? wi.mistakePayload.reason,
                            onChange: (e) => setWrongReasons((prev) => ({ ...prev, [wi.id]: e.target.value })),
                          }),
                        ),
                      ),
                      h(
                        'button',
                        { type: 'button', className: 'zw-btn zw-btn-primary', disabled: importingWrong, onClick: handleManualImportMistakes },
                        importingWrong ? '正在写入错题本…' : `将选中 ${finalResult.wrongItems.filter((w) => selectedWrongIds[w.id]).length} 道错题写入错题本`,
                      ),
                    ),
            )
          : null,
        (paper?.items || []).map((it, idx) => {
          const isObj = it.type === 'single' || it.type === 'multiple'
          const ua = String(answers[it.id] || '').trim()
          const objPassed = isObj && normalizeClientLetters(ua) === normalizeClientLetters(it.answer)
          const sg = subjectiveGrades[it.id] || null
          const fg = gradedById[it.id] || null
          const passed = fg ? fg.passed : (isObj ? objPassed : sg?.passed)
          return h(
            'div',
            { key: it.id, className: 'zw-mistake-item' },
            h(
              'div',
              { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 6 } },
              h('strong', null, `第 ${idx + 1} 题 · ${it.tag || ''}（${it.score} 分）`),
              passed === true
                ? h('span', { className: 'zw-pill zw-score-good' }, '正确')
                : passed === false
                  ? h('span', { className: 'zw-pill zw-score-weak' }, '待巩固')
                  : h('span', { className: 'zw-pill zw-score-mid' }, '待评'),
            ),
            h('div', { style: { whiteSpace: 'pre-wrap', marginBottom: 6 } }, it.stem),
            (it.options || []).length > 0
              ? h('div', { className: 'zw-sub', style: { marginBottom: 6 } }, it.options.join('  /  '))
              : null,
            h('div', { className: 'zw-sub', style: { marginBottom: 4 } }, `我的作答：${ua || '（未作答）'}`),
            h('div', { style: { fontWeight: 600, marginBottom: 4, whiteSpace: 'pre-wrap' } }, `参考答案：${it.answer}`),
            it.explanation ? h('div', { className: 'zw-sub', style: { marginBottom: 6, whiteSpace: 'pre-wrap' } }, `采分点解析：${it.explanation}`) : null,
            sg?.feedback ? h('div', { className: 'zw-sub', style: { color: 'var(--zw-accent)', marginBottom: 6 } }, `AI 批改评语（${sg.earnedScore}/${sg.maxScore} 分）：${sg.feedback}`) : null,
            !isObj && !finalResult
              ? h(
                  'div',
                  { className: 'zw-row', style: { marginTop: 6 } },
                  h('button', { type: 'button', disabled: gradingAi, className: `zw-btn ${sg?.selfRating === 'good' ? 'zw-btn-primary' : ''}`, onClick: () => setSubjectiveGrades((p) => ({ ...p, [it.id]: { selfRating: 'good', passed: true, earnedScore: it.score, maxScore: it.score, reason: '' } })) }, '自评：答对'),
                  h('button', { type: 'button', disabled: gradingAi, className: `zw-btn ${sg?.selfRating === 'partial' ? 'zw-btn-warn' : ''}`, onClick: () => setSubjectiveGrades((p) => ({ ...p, [it.id]: { selfRating: 'partial', passed: false, earnedScore: roundHalf(it.score / 2), maxScore: it.score, reason: '主观题部分漏点' } })) }, `自评：部分漏点（${roundHalf(it.score / 2)}分·记错题）`),
                  h('button', { type: 'button', disabled: gradingAi, className: `zw-btn ${sg?.selfRating === 'again' ? 'zw-btn-warn' : ''}`, onClick: () => setSubjectiveGrades((p) => ({ ...p, [it.id]: { selfRating: 'again', passed: false, earnedScore: 0, maxScore: it.score, reason: '主观题未掌握' } })) }, '自评：不会（记错题）'),
                )
              : null,
          )
        }),
      )
    }

    function ScheduleEditor({ profile, onSaved, onNotify }) {
      const [dayKey, setDayKey] = useState('1')
      const [busy, setBusy] = useState(false)
      const [newTime, setNewTime] = useState('19:30-20:40')
      const [newTitle, setNewTitle] = useState('')
      const [newCourse, setNewCourse] = useState(profile.courses?.[0]?.code || 'GENERAL')
      const [newMins, setNewMins] = useState('70')

      const dayBlocks = profile.weeklySchedule?.[dayKey] || []

      async function saveDayBlocks(nextBlocks) {
        setBusy(true)
        try {
          const nextSchedule = { ...(profile.weeklySchedule || {}), [dayKey]: nextBlocks }
          await apiFetch('/profile/schedule', { method: 'PUT', body: JSON.stringify({ weeklySchedule: nextSchedule }) })
          onNotify(`已更新${WEEKDAY_LABELS[dayKey]}课表`)
          await onSaved()
        } catch (err) {
          onNotify(`更新课表失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleAddBlock(e) {
        e.preventDefault()
        const mins = Number(newMins)
        if (!newTitle.trim() || !Number.isInteger(mins) || mins < 1) {
          onNotify('请填写任务名称和有效分钟数')
          return
        }
        const nextBlocks = [
          ...dayBlocks,
          { id: `w${dayKey}-${Date.now()}`, time: newTime.trim(), title: newTitle.trim(), courseCode: newCourse, kind: 'main', minutes: mins },
        ]
        setNewTitle('')
        await saveDayBlocks(nextBlocks)
      }

      return h(
        'div',
        { className: 'zw-card' },
        h(
          'div',
          { className: 'zw-card-title' },
          h('span', null, '每周课表配置'),
          h(
            'div',
            { className: 'zw-row' },
            Object.entries(WEEKDAY_LABELS).map(([k, label]) =>
              h('button', { key: k, className: `zw-btn ${dayKey === k ? 'zw-btn-primary' : ''}`, onClick: () => setDayKey(k) }, label),
            ),
          ),
        ),
        dayBlocks.length === 0
          ? h('p', { className: 'zw-sub' }, `${WEEKDAY_LABELS[dayKey]}暂未排课`)
          : dayBlocks.map((b) =>
              h(
                'div',
                { key: b.id, className: 'zw-block', style: { cursor: 'default' } },
                h('div', null, h('strong', null, b.title), h('div', { className: 'zw-sub' }, `${b.time || '不限时'} · ${b.courseCode} · ${b.minutes} 分钟`)),
                h('button', { className: 'zw-btn', disabled: busy, onClick: () => saveDayBlocks(dayBlocks.filter((x) => x.id !== b.id)) }, '移除'),
              ),
            ),
        h(
          'form',
          { className: 'zw-row', style: { marginTop: 10 }, onSubmit: handleAddBlock },
          h('input', { className: 'zw-input', placeholder: '时段', value: newTime, onChange: (e) => setNewTime(e.target.value), style: { width: 110 } }),
          h('input', { className: 'zw-input', placeholder: '任务内容', value: newTitle, onChange: (e) => setNewTitle(e.target.value), style: { flex: 1, minWidth: 140 } }),
          h(
            'select',
            { className: 'zw-input', value: newCourse, onChange: (e) => setNewCourse(e.target.value) },
            (profile.courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
            h('option', { value: 'ENGLISH' }, 'ENGLISH'),
            h('option', { value: 'REVIEW' }, 'REVIEW'),
          ),
          h('input', { className: 'zw-input', type: 'number', min: 1, max: 600, value: newMins, onChange: (e) => setNewMins(e.target.value), style: { width: 72 } }),
          h('button', { className: 'zw-btn zw-btn-primary', type: 'submit', disabled: busy }, '添加课表项'),
        ),
      )
    }

    function renderInlineMd(str, keyPrefix = 'in') {
      const s = String(str || '')
      const nodes = []
      const re = /(\*\*([^*]+)\*\*|`([^`]+)`)/g
      let last = 0
      let idx = 0
      let m
      while ((m = re.exec(s)) !== null) {
        if (m.index > last) nodes.push(s.slice(last, m.index))
        if (m[2] !== undefined) {
          nodes.push(h('strong', { key: `${keyPrefix}-b-${idx++}`, style: { color: '#c7d2fe', fontWeight: 700 } }, m[2]))
        } else if (m[3] !== undefined) {
          nodes.push(h('code', { key: `${keyPrefix}-c-${idx++}`, style: { padding: '1px 5px', borderRadius: 4, background: 'var(--zw-accent-soft)', fontSize: '0.92em' } }, m[3]))
        }
        last = re.lastIndex
      }
      if (last < s.length) nodes.push(s.slice(last))
      return nodes.length > 0 ? nodes : s
    }

    function RichMarkdownView({ text }) {
      const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
      const blocks = []
      let i = 0
      while (i < lines.length) {
        const line = lines[i].trim()
        if (!line || /^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
          i += 1
          continue
        }
        const heading = line.match(/^(#{1,3})\s+(.+)$/)
        if (heading) {
          const level = heading[1].length
          blocks.push(
            h(
              'div',
              {
                key: `h-${i}`,
                style: {
                  fontWeight: 700,
                  fontSize: level === 1 ? 15 : 13.5,
                  marginTop: blocks.length > 0 ? 12 : 0,
                  marginBottom: 6,
                  paddingLeft: 8,
                  borderLeft: '3px solid var(--zw-accent)',
                  lineHeight: 1.4,
                },
              },
              renderInlineMd(heading[2], `h-${i}`),
            ),
          )
          i += 1
          continue
        }
        if (line.startsWith('|') && line.endsWith('|')) {
          const tableRows = []
          while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
            const cells = lines[i].trim().slice(1, -1).split('|').map((c) => c.trim())
            if (!cells.every((c) => /^:?-+:?$/.test(c))) tableRows.push(cells)
            i += 1
          }
          if (tableRows.length > 0) {
            blocks.push(
              h(
                'table',
                {
                  key: `t-${i}`,
                  style: { width: '100%', borderCollapse: 'collapse', fontSize: 12.5, margin: '8px 0' },
                },
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    tableRows[0].map((c, ci) =>
                      h('th', { key: ci, style: { textAlign: 'left', padding: '5px 8px', borderBottom: '1px solid rgba(128,128,128,0.35)' } }, renderInlineMd(c, `th-${i}-${ci}`)),
                    ),
                  ),
                ),
                h(
                  'tbody',
                  null,
                  tableRows.slice(1).map((row, ri) =>
                    h(
                      'tr',
                      { key: ri },
                      row.map((c, ci) =>
                        h('td', { key: ci, style: { padding: '5px 8px', borderBottom: '1px solid rgba(128,128,128,0.16)' } }, renderInlineMd(c, `td-${i}-${ri}-${ci}`)),
                      ),
                    ),
                  ),
                ),
              ),
            )
          }
          continue
        }
        if (/^([-*•]|\d+[.、)])\s+/.test(line)) {
          const listItems = []
          const isOrdered = /^\d+[.、)]\s+/.test(line)
          while (i < lines.length && /^([-*•]|\d+[.、)])\s+/.test(lines[i].trim())) {
            const itemText = lines[i].trim().replace(/^([-*•]|\d+[.、)])\s+/, '')
            listItems.push(h('li', { key: `li-${i}`, style: { marginBottom: 5, lineHeight: 1.6 } }, renderInlineMd(itemText, `li-${i}`)))
            i += 1
          }
          blocks.push(h(isOrdered ? 'ol' : 'ul', { key: `ul-${i}`, style: { margin: '4px 0 8px', paddingLeft: 20 } }, listItems))
          continue
        }
        blocks.push(h('p', { key: `p-${i}`, style: { margin: '0 0 6px', lineHeight: 1.65 } }, renderInlineMd(line, `p-${i}`)))
        i += 1
      }
      return h('div', { style: { fontSize: 13.5 } }, blocks)
    }

    function AnalyticsDashboardCard({ courses, refreshTick, onNotify }) {
      const [days, setDays] = useState(90)
      const [courseFilter, setCourseFilter] = useState('')
      const [analytics, setAnalytics] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [loading, setLoading] = useState(true)
      const [diagBusy, setDiagBusy] = useState(false)
      const [diagnosis, setDiagnosis] = useState('')
      const reqSeqRef = useRef(0)
      const diagReqSeqRef = useRef(0)

      useEffect(() => {
        diagReqSeqRef.current += 1
        setDiagnosis('')
        setDiagBusy(false)
      }, [days, courseFilter, refreshTick])

      const fetchAnalytics = useCallback(async () => {
        const reqId = ++reqSeqRef.current
        setLoading(true)
        setLoadError('')
        try {
          const qs = new URLSearchParams({ days: String(days) })
          if (courseFilter) qs.set('course', courseFilter)
          const res = await apiFetch(`/analytics?${qs.toString()}`)
          if (reqId !== reqSeqRef.current) return
          setAnalytics(res)
        } catch (err) {
          if (reqId === reqSeqRef.current) {
            setAnalytics(null)
            setLoadError(err.message)
            onNotify(`加载复盘统计失败：${err.message}`)
          }
        } finally {
          if (reqId === reqSeqRef.current) setLoading(false)
        }
      }, [days, courseFilter, onNotify])

      useEffect(() => {
        fetchAnalytics()
      }, [fetchAnalytics, refreshTick])

      async function handleAiDiagnose() {
        if (diagBusy) return
        const mySeq = ++diagReqSeqRef.current
        setDiagBusy(true)
        try {
          const res = await apiFetch('/analytics/ai-diagnose', {
            method: 'POST',
            body: JSON.stringify({ days, courseCode: courseFilter }),
          })
          if (mySeq !== diagReqSeqRef.current) return
          setDiagnosis(res.diagnosis || '')
          onNotify('AI 阶段性复盘诊断已生成')
        } catch (err) {
          if (mySeq === diagReqSeqRef.current) onNotify(`AI 诊断失败：${err.message}`)
        } finally {
          if (mySeq === diagReqSeqRef.current) setDiagBusy(false)
        }
      }

      const heatColors = [
        'var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.14))',
        'rgba(99, 102, 241, 0.28)',
        'rgba(99, 102, 241, 0.52)',
        'rgba(79, 70, 229, 0.78)',
        '#007AFF',
      ]

      // 渲染 90 天热力图（纯内联 SVG）
      const heatmapItems = analytics?.heatmap || []
      const firstWeekday = heatmapItems[0]?.weekday || 1
      const padCells = Array.from({ length: firstWeekday - 1 }).map(() => null)
      const allCells = [...padCells, ...heatmapItems]
      const totalCols = Math.ceil(allCells.length / 7)
      const cellSize = 13
      const cellGap = 3
      const heatSvgW = Math.max(240, totalCols * (cellSize + cellGap) + 4)
      const heatSvgH = 7 * (cellSize + cellGap) + 4

      // 渲染测验得分率折线图（纯内联 SVG）
      const quizPoints = analytics?.quizTrend || []
      const chartW = 540
      const chartH = 140
      const padL = 32
      const padR = 14
      const padT = 14
      const padB = 24
      const innerW = chartW - padL - padR
      const innerH = chartH - padT - padB
      const polylinePts = quizPoints
        .map((q, idx) => {
          const x = quizPoints.length === 1 ? padL + innerW / 2 : padL + (idx / (quizPoints.length - 1)) * innerW
          const y = padT + ((100 - q.accuracyPct) / 100) * innerH
          return `${x.toFixed(1)},${y.toFixed(1)}`
        })
        .join(' ')

      return h(
        'div',
        { className: 'zw-card' },
        h(
          'div',
          { className: 'zw-card-title' },
          h('span', null, '复盘与学习趋势看板（纯本地零依赖 SVG）'),
          h(
            'div',
            { className: 'zw-row' },
            h(
              'select',
              { className: 'zw-input', value: String(days), onChange: (e) => setDays(Number(e.target.value)) },
              h('option', { value: '30' }, '近 30 天'),
              h('option', { value: '90' }, '近 90 天'),
              h('option', { value: '180' }, '近 180 天'),
            ),
            h(
              'select',
              { className: 'zw-input', value: courseFilter, onChange: (e) => setCourseFilter(e.target.value) },
              h('option', { value: '' }, '全部科目'),
              (courses || []).map((c) => h('option', { key: c.code, value: c.code }, `${c.code} ${c.name}`)),
            ),
            h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: diagBusy, onClick: handleAiDiagnose }, diagBusy ? '诊断生成中…' : '✨ AI 阶段复盘诊断'),
          ),
        ),
        loading && !analytics
          ? h('div', { className: 'zw-sub' }, '正在汇总学习数据…')
          : loadError
            ? h('div', { className: 'zw-error' }, `加载复盘统计失败：${loadError}`)
            : analytics
            ? h(
                'div',
                null,
                h(
                  'div',
                  { className: 'zw-grid' },
                  h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, `${analytics.stats.totalFocusHours}h`), h('div', { className: 'zw-kpi-label' }, `近 ${analytics.days} 天累计专注（${analytics.stats.totalFocusMinutes} 分钟）`)),
                  h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, `${analytics.stats.activeDays} 天`), h('div', { className: 'zw-kpi-label' }, `活跃学习 · 最长连打 ${analytics.stats.longestStreakDays} 天`)),
                  h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, analytics.stats.avgQuizAccuracy === null ? '—' : `${analytics.stats.avgQuizAccuracy}%`), h('div', { className: 'zw-kpi-label' }, `模拟测验均分（共 ${analytics.stats.quizCount} 场）`)),
                  h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, `${analytics.stats.totalMistakes} 道`), h('div', { className: 'zw-kpi-label' }, `错题累计 · 加班保底 ${analytics.stats.overtimeDays} 天`)),
                ),
                h(
                  'div',
                  { style: { marginBottom: 14 } },
                  h('div', { style: { fontSize: 13, fontWeight: 600, marginBottom: 6 } }, `近 ${analytics.days} 天学习打卡热力图`),
                  h(
                    'div',
                    { style: { overflowX: 'auto', paddingBottom: 4 } },
                    h(
                      'svg',
                      { width: heatSvgW, height: heatSvgH, viewBox: `0 0 ${heatSvgW} ${heatSvgH}`, role: 'img', 'aria-label': '学习打卡热力图' },
                      allCells.map((cell, idx) => {
                        if (!cell) return null
                        const col = Math.floor(idx / 7)
                        const row = idx % 7
                        const x = col * (cellSize + cellGap) + 2
                        const y = row * (cellSize + cellGap) + 2
                        return h(
                          'rect',
                          {
                            key: cell.date,
                            x,
                            y,
                            width: cellSize,
                            height: cellSize,
                            rx: 3,
                            fill: heatColors[cell.level] || heatColors[0],
                          },
                          h('title', null, `${cell.date} · 专注 ${cell.focusMinutes} 分钟 · 打卡 ${cell.completedBlocks} 项${cell.overtimeMode ? '（加班保底）' : ''}`),
                        )
                      }),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'zw-grid' },
                  h(
                    'div',
                    { className: 'zw-card', style: { marginBottom: 0 } },
                    h('div', { style: { fontSize: 13, fontWeight: 600, marginBottom: 8 } }, '模拟测验正确率走势'),
                    quizPoints.length === 0
                      ? h('div', { className: 'zw-sub' }, '暂无模拟测验记录，去「模拟测验」考一场后这里会自动绘制进步曲线。')
                      : h(
                          'svg',
                          { width: '100%', viewBox: `0 0 ${chartW} ${chartH}`, style: { maxHeight: 160 } },
                          [0, 50, 100].map((v) => {
                            const y = padT + ((100 - v) / 100) * innerH
                            return h(
                              'g',
                              { key: v },
                              h('line', { x1: padL, y1: y, x2: chartW - padR, y2: y, stroke: 'rgba(128,128,128,0.22)', strokeDasharray: '3 3' }),
                              h('text', { x: 4, y: y + 4, fontSize: 10, fill: 'currentColor', opacity: 0.65 }, `${v}%`),
                            )
                          }),
                          quizPoints.length > 1
                            ? h('polyline', { fill: 'none', stroke: 'var(--zw-accent, #007AFF)', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', points: polylinePts })
                            : null,
                          quizPoints.map((q, idx) => {
                            const x = quizPoints.length === 1 ? padL + innerW / 2 : padL + (idx / (quizPoints.length - 1)) * innerW
                            const y = padT + ((100 - q.accuracyPct) / 100) * innerH
                            return h(
                              'circle',
                              { key: q.sessionId || idx, cx: x, cy: y, r: 4, fill: 'var(--zw-accent, #007AFF)' },
                              h('title', null, `${q.date} ${q.title}：${q.accuracyPct}%（${q.earnedScore}/${q.totalScore} 分）`),
                            )
                          }),
                        ),
                  ),
                  h(
                    'div',
                    { className: 'zw-card', style: { marginBottom: 0 } },
                    h('div', { style: { fontSize: 13, fontWeight: 600, marginBottom: 8 } }, '高频失分原因 Top 8'),
                    (analytics.reasonBreakdown || []).length === 0
                      ? h('div', { className: 'zw-sub' }, '暂无错题失分原因统计。')
                      : (analytics.reasonBreakdown || []).map((r) =>
                          h(
                            'div',
                            { key: r.reason, style: { marginBottom: 7 } },
                            h(
                              'div',
                              { className: 'zw-row', style: { justifyContent: 'space-between', fontSize: 12 } },
                              h('span', null, r.reason),
                              h('strong', null, `${r.count} 次 (${r.pct}%)`),
                            ),
                            h('div', { className: 'zw-bar-track' }, h('div', { className: 'zw-bar-fill zw-bar-weak', style: { width: `${Math.max(4, r.pct)}%` } })),
                          ),
                        ),
                  ),
                ),
                (analytics.courseFocus30d || []).length > 0
                  ? h(
                      'div',
                      { style: { marginTop: 12 } },
                      h('div', { style: { fontSize: 13, fontWeight: 600, marginBottom: 6 } }, '近 30 天各科专注时长分布'),
                      h(
                        'div',
                        { className: 'zw-row' },
                        analytics.courseFocus30d.map((cf) =>
                          h('span', { key: cf.courseCode, className: 'zw-pill' }, `${cf.courseName}：${cf.minutes} 分钟 (${cf.pct}%)`),
                        ),
                      ),
                    )
                  : null,
                diagnosis
                  ? h(
                      'div',
                      {
                        style: {
                          marginTop: 12,
                          padding: '14px 16px',
                          borderRadius: 10,
                          border: '1px solid var(--zw-border)',
                          background: 'var(--zw-surface-elevated)',
                        },
                      },
                      h(
                        'div',
                        { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 10 } },
                        h('strong', { style: { fontSize: 13.5 } }, '✨ AI 阶段复盘诊断报告'),
                        h('button', { type: 'button', className: 'zw-btn', style: { padding: '2px 8px', fontSize: 11.5 }, onClick: () => setDiagnosis('') }, '收起'),
                      ),
                      h(RichMarkdownView, { text: diagnosis }),
                    )
                  : null,
              )
            : null,
      )
    }

    function ProfileOnboardingCard({ root, onInitialized, onNotify }) {
      const [templates, setTemplates] = useState([])
      const [busy, setBusy] = useState(false)
      const [selectedTpl, setSelectedTpl] = useState(null)
      const [customTitle, setCustomTitle] = useState('')
      const [customExamDate, setCustomExamDate] = useState('')
      const [customCourses, setCustomCourses] = useState([])
      const [aiGoal, setAiGoal] = useState('')
      const [aiExamDate, setAiExamDate] = useState('')
      const [aiMinutes, setAiMinutes] = useState('90')
      const [draft, setDraft] = useState(null)

      useEffect(() => {
        const ORDER = ['self-study-general', 'kaoyan-general', 'gongkao-general', 'cert-general']
        apiFetch('/profile/templates')
          .then((res) => {
            const visible = (res.items || [])
              .filter((t) => t.templateId !== 'zhejiang-chinese-202704')
              .sort((a, b) => {
                const ia = ORDER.indexOf(a.templateId)
                const ib = ORDER.indexOf(b.templateId)
                return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
              })
            setTemplates(visible)
          })
          .catch(() => setTemplates([]))
      }, [])

      function openCustomize(tpl) {
        setSelectedTpl(tpl)
        setCustomTitle(tpl.title || '')
        setCustomExamDate(tpl.examDate || '')
        setCustomCourses(
          Array.isArray(tpl.courses) && tpl.courses.length > 0
            ? tpl.courses.map((c) => ({ code: c.code, name: c.name }))
            : [
                { code: 'SUBJ-01', name: '核心科目一' },
                { code: 'SUBJ-02', name: '核心科目二' },
              ],
        )
      }

      async function applyTemplate(templateId, customize = null) {
        if (busy) return
        setBusy(true)
        try {
          const payload = customize ? { templateId, customize } : { templateId }
          await apiFetch('/profile/init', { method: 'POST', body: JSON.stringify(payload) })
          onNotify('学习计划已就绪，欢迎开始今天的学习！')
          await onInitialized()
        } catch (err) {
          onNotify(`初始化失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      function handleConfirmCustomize(e) {
        e.preventDefault()
        if (!selectedTpl || busy) return
        const validCourses = customCourses
          .map((c, idx) => ({ code: (c.code || `SUBJ-0${idx + 1}`).trim(), name: (c.name || '').trim() }))
          .filter((c) => c.name)
        if (validCourses.length === 0) {
          onNotify('请至少填写 1 门学习科目名称')
          return
        }
        applyTemplate(selectedTpl.templateId, {
          title: customTitle.trim() || selectedTpl.title,
          examDate: customExamDate || selectedTpl.examDate,
          courses: validCourses,
        })
      }

      async function handleAiGenerate() {
        if (!aiGoal.trim() || busy) return
        setBusy(true)
        try {
          const res = await apiFetch('/profile/ai-generate', {
            method: 'POST',
            body: JSON.stringify({ goalText: aiGoal.trim(), examDate: aiExamDate || undefined, dailyMinutes: Number(aiMinutes) || 90 }),
          })
          setDraft(res.draftProfile)
          onNotify('AI 已生成方案草案，请确认下方科目与考期后点击启用')
        } catch (err) {
          onNotify(friendlyAiError(err, 'AI 生成学习方案'))
        } finally {
          setBusy(false)
        }
      }

      async function handleApplyDraft() {
        if (!draft || busy) return
        setBusy(true)
        try {
          await apiFetch('/profile/init', { method: 'POST', body: JSON.stringify({ profile: draft }) })
          onNotify('AI 学习方案已启用！')
          await onInitialized()
        } catch (err) {
          onNotify(`启用失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleImportJsonFile(e) {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file || busy) return
        if (file.size > 1024 * 1024) {
          onNotify('配置文件不能超过 1 MB')
          return
        }
        try {
          const parsed = JSON.parse(await file.text())
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.courses)) {
            onNotify('JSON 格式无效：缺少 courses 科目列表')
            return
          }
          setDraft(parsed)
          onNotify('已加载本地配置包，请预览下方信息后点击「确认启用」')
        } catch (err) {
          onNotify(`解析 JSON 失败：${err.message}`)
        }
      }

      return h(
        'div',
        null,
        h(
          'div',
          { className: 'zw-card' },
          h('h2', { className: 'zw-title', style: { marginBottom: 6 } }, '欢迎来到求索 · DSH Study'),
          h('p', { className: 'zw-sub', style: { marginBottom: 16 } }, '不止于应试，不止于课堂。选择一套通用模板快速起步，或用一句话让 AI 帮你生成专属学习计划。'),
          selectedTpl
            ? h(
                'form',
                {
                  onSubmit: handleConfirmCustomize,
                  style: {
                    padding: '16px 18px',
                    borderRadius: 14,
                    border: '1px solid var(--zw-accent)',
                    background: 'var(--zw-accent-soft)',
                    marginBottom: 14,
                  },
                },
                h(
                  'div',
                  { className: 'zw-card-title', style: { marginBottom: 10 } },
                  h('span', null, `30 秒定制你的计划（基于：${selectedTpl.title}）`),
                  h('button', { type: 'button', className: 'zw-btn', onClick: () => setSelectedTpl(null) }, '返回重选模板'),
                ),
                h(
                  'div',
                  { className: 'zw-row', style: { marginBottom: 10, gap: 12 } },
                  h(
                    'label',
                    { className: 'zw-row', style: { flex: 1, minWidth: 220 } },
                    h('span', { className: 'zw-sub', style: { marginTop: 0, whiteSpace: 'nowrap' } }, '计划名称：'),
                    h('input', { className: 'zw-input', style: { flex: 1 }, value: customTitle, onChange: (e) => setCustomTitle(e.target.value), placeholder: '例如：2027 自主学习计划' }),
                  ),
                  h(
                    'label',
                    { className: 'zw-row' },
                    h('span', { className: 'zw-sub', style: { marginTop: 0, whiteSpace: 'nowrap' } }, '目标考试日期：'),
                    h('input', { className: 'zw-input', type: 'date', value: customExamDate, onChange: (e) => setCustomExamDate(e.target.value) }),
                  ),
                ),
                h('div', { className: 'zw-sub', style: { marginBottom: 6 } }, '本阶段学习科目（直接改成你正在学的科目名称，后续随时可调）：'),
                customCourses.map((c, idx) =>
                  h(
                    'div',
                    { key: idx, className: 'zw-row', style: { marginBottom: 6 } },
                    h('input', {
                      className: 'zw-input',
                      style: { flex: 1 },
                      value: c.name,
                      placeholder: `科目 ${idx + 1} 名称`,
                      onChange: (e) => setCustomCourses((list) => list.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))),
                    }),
                    customCourses.length > 1
                      ? h('button', { type: 'button', className: 'zw-btn', onClick: () => setCustomCourses((list) => list.filter((_, i) => i !== idx)) }, '移除')
                      : null,
                  ),
                ),
                h(
                  'div',
                  { className: 'zw-row', style: { marginTop: 12 } },
                  h('button', {
                    type: 'button',
                    className: 'zw-btn',
                    onClick: () => setCustomCourses((list) => {
                      const used = new Set(list.map((it) => String(it.code || '').trim().toUpperCase()))
                      let n = 1
                      let nextCode = `SUBJ-${String(n).padStart(2, '0')}`
                      while (used.has(nextCode)) {
                        n += 1
                        nextCode = `SUBJ-${String(n).padStart(2, '0')}`
                      }
                      return [...list, { code: nextCode, name: '' }]
                    }),
                  }, '+ 添加科目'),
                  h('button', { type: 'submit', className: 'zw-btn zw-btn-primary', disabled: busy }, busy ? '正在初始化…' : '确认并进入工作台 →'),
                  h('button', { type: 'button', className: 'zw-btn', disabled: busy, onClick: () => applyTemplate(selectedTpl.templateId) }, '跳过定制，直接使用默认模板'),
                ),
              )
            : h(
                'div',
                { className: 'zw-grid' },
                templates.map((t) =>
                  h(
                    'div',
                    { key: t.templateId, className: 'zw-card', style: { marginBottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 } },
                    h(
                      'div',
                      null,
                      h('div', { style: { fontWeight: 600, fontSize: 15, marginBottom: 4 } }, t.title),
                      h('div', { className: 'zw-sub' }, `${t.examLabel} · ${t.courseCount} 门默认科目（可随时自定义）`),
                    ),
                    h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy, onClick: () => openCustomize(t) }, '使用此模板'),
                  ),
                ),
              ),
          h('div', { className: 'zw-sub', style: { marginTop: 12, fontSize: 12 } }, `本地学习区目录：${root || '未指定'}（全部笔记与记录均保存在本地，随时可导出备份）`),
        ),
        h(
          'div',
          { className: 'zw-card' },
          h('div', { className: 'zw-card-title' }, '✨ 用一句话让 AI 帮你生成专属计划（任意考试与自学通用）'),
          h('textarea', {
            className: 'zw-textarea',
            rows: 3,
            placeholder: '例如：准备 2027 年 9 月法考，科目民法、刑法、行政法，工作日每晚 2 小时，周末 4 小时…',
            value: aiGoal,
            onChange: (e) => setAiGoal(e.target.value),
            style: { marginBottom: 10 },
          }),
          h(
            'div',
            { className: 'zw-row', style: { marginBottom: 10, gap: 12 } },
            h(
              'label',
              { className: 'zw-row', style: { gap: 6 } },
              h('span', { className: 'zw-sub', style: { marginTop: 0, whiteSpace: 'nowrap' } }, '目标考试日期（可选）：'),
              h('input', { className: 'zw-input', type: 'date', value: aiExamDate, onChange: (e) => setAiExamDate(e.target.value) }),
            ),
            h(
              'label',
              { className: 'zw-row', style: { gap: 6 } },
              h('span', { className: 'zw-sub', style: { marginTop: 0, whiteSpace: 'nowrap' } }, '每日计划时长（分钟）：'),
              h('input', { className: 'zw-input', type: 'number', min: 15, max: 600, value: aiMinutes, onChange: (e) => setAiMinutes(e.target.value), style: { width: 86 } }),
            ),
            h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy || !aiGoal.trim(), onClick: handleAiGenerate }, busy ? 'AI 规划中…' : '生成计划草案'),
            h(
              'label',
              { className: 'zw-btn', style: { cursor: 'pointer' } },
              '导入 .profile.json',
              h('input', { type: 'file', accept: '.json', style: { display: 'none' }, onChange: handleImportJsonFile }),
            ),
          ),
          draft
            ? h(
                'div',
                { className: 'zw-warn-box' },
                h('div', { style: { fontWeight: 600, marginBottom: 4 } }, `草案预览：${draft.title}（考试日：${draft.examTarget.examDate}）`),
                h('div', { className: 'zw-sub', style: { marginBottom: 8 } }, `科目：${(draft.courses || []).map((c) => `${c.code} ${c.name}`).join('、')}`),
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy, onClick: handleApplyDraft }, '确认启用此 AI 方案'),
              )
            : null,
        ),
      )
    }

    function ProfileConfigEditor({ profile, onSaved, onNotify }) {
      const [openMeta, setOpenMeta] = useState(false)
      const [openCourses, setOpenCourses] = useState(false)
      const [openAi, setOpenAi] = useState(false)
      const [title, setTitle] = useState(profile.title || '')
      const [examLabel, setExamLabel] = useState(profile.examTarget?.label || '')
      const [examDate, setExamDate] = useState(profile.examTarget?.examDate || '')
      const [planStartDate, setPlanStartDate] = useState(profile.examTarget?.planStartDate || '')
      const [rulesText, setRulesText] = useState((profile.rules || []).join('\n'))
      const [metaDirty, setMetaDirty] = useState(false)
      const [coursesDraft, setCoursesDraft] = useState(() => (profile.courses || []).map((c) => ({ ...c, _existing: true })))
      const [coursesDirty, setCoursesDirty] = useState(false)
      const [aiGoal, setAiGoal] = useState('')
      const [aiExamDate, setAiExamDate] = useState('')
      const [aiDraft, setAiDraft] = useState(null)
      const [pendingImport, setPendingImport] = useState(null)
      const [busy, setBusy] = useState(false)

      // 仅在对应草稿未修改时同步远端 profile，防止后台刷新清空未保存编辑（解决 P1-07）
      useEffect(() => {
        if (!metaDirty) {
          setTitle(profile.title || '')
          setExamLabel(profile.examTarget?.label || '')
          setExamDate(profile.examTarget?.examDate || '')
          setPlanStartDate(profile.examTarget?.planStartDate || '')
          setRulesText((profile.rules || []).join('\n'))
        }
        if (!coursesDirty) {
          setCoursesDraft((profile.courses || []).map((c) => ({ ...c, _existing: true })))
        }
      }, [profile, metaDirty, coursesDirty])

      async function handleSaveMeta(e) {
        e.preventDefault()
        if (busy) return
        setBusy(true)
        try {
          const rules = rulesText.split('\n').map((s) => s.trim()).filter(Boolean)
          await apiFetch('/profile/meta', {
            method: 'PUT',
            body: JSON.stringify({
              expectedUpdatedAt: profile.updatedAt,
              title: title.trim(),
              examTarget: { label: examLabel.trim(), examDate, planStartDate, weekStartDay: 1 },
              rules,
            }),
          })
          setMetaDirty(false)
          setOpenMeta(false)
          onNotify('已保存方案元信息与学习铁律')
          await onSaved()
        } catch (err) {
          onNotify(`保存失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleSaveCourses() {
        if (busy) return
        setBusy(true)
        try {
          await apiFetch('/profile/courses', {
            method: 'PUT',
            body: JSON.stringify({
              expectedUpdatedAt: profile.updatedAt,
              courses: coursesDraft.map(({ _existing, ...c }) => ({
                ...c,
                credits: Number(c.credits) || 0,
              })),
            }),
          })
          setCoursesDirty(false)
          setOpenCourses(false)
          onNotify('已保存科目配置')
          await onSaved()
        } catch (err) {
          onNotify(`保存科目失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      function handleExportJson() {
        downloadJson(profile, `${profile.profileId || 'study'}.profile.json`)
        onNotify('已导出 study-profile.json 配置包')
      }

      // 导入 JSON 先预览确认再覆盖（解决 P0-02 & P2-04）
      async function handleImportJson(e) {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file || busy) return
        if (file.size > 1024 * 1024) {
          onNotify('配置文件大小不能超过 1 MB')
          return
        }
        try {
          const parsed = JSON.parse(await file.text())
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !Array.isArray(parsed.courses)) {
            onNotify('JSON 配置格式无效：缺少 courses 科目列表')
            return
          }
          setPendingImport(parsed)
          onNotify('已读取配置包，请确认下方预览后再执行覆盖')
        } catch (err) {
          onNotify(`解析 JSON 失败：${err.message}`)
        }
      }

      async function handleConfirmImport() {
        if (!pendingImport || busy) return
        setBusy(true)
        try {
          await apiFetch('/profile/init', { method: 'POST', body: JSON.stringify({ profile: pendingImport, force: true }) })
          setPendingImport(null)
          setMetaDirty(false)
          setCoursesDirty(false)
          onNotify('已导入并替换当前学习方案')
          await onSaved()
        } catch (err) {
          onNotify(`导入失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleAiGenerate() {
        if (!aiGoal.trim() || busy) return
        setBusy(true)
        try {
          const res = await apiFetch('/profile/ai-generate', {
            method: 'POST',
            body: JSON.stringify({ goalText: aiGoal.trim(), examDate: aiExamDate || undefined }),
          })
          setAiDraft(res.draftProfile)
          onNotify('AI 新方案草案已生成，可微调标题与考期后确认替换')
        } catch (err) {
          onNotify(`AI 生成失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      async function handleConfirmReplaceAiDraft() {
        if (!aiDraft || busy) return
        setBusy(true)
        try {
          await apiFetch('/profile/init', { method: 'POST', body: JSON.stringify({ profile: aiDraft, force: true }) })
          setAiDraft(null)
          setOpenAi(false)
          setMetaDirty(false)
          setCoursesDirty(false)
          onNotify('已替换为新的 AI 备考方案')
          await onSaved()
        } catch (err) {
          onNotify(`替换失败：${err.message}`)
        } finally {
          setBusy(false)
        }
      }

      return h(
        'div',
        { className: 'zw-card' },
        h(
          'div',
          { className: 'zw-card-title' },
          h('span', null, '可视化方案配置 & 模板导入导出（零手写 JSON）'),
          h(
            'div',
            { className: 'zw-row' },
            h('button', { type: 'button', className: 'zw-btn', onClick: () => setOpenMeta((v) => !v) }, openMeta ? '收起考期编辑' : '编辑考期与铁律'),
            h('button', { type: 'button', className: 'zw-btn', onClick: () => setOpenCourses((v) => !v) }, openCourses ? '收起科目管理' : '管理科目'),
            h('button', { type: 'button', className: 'zw-btn', onClick: () => setOpenAi((v) => !v) }, openAi ? '收起 AI 建考期' : '✨ AI 重建方案'),
            h('button', { type: 'button', className: 'zw-btn', onClick: handleExportJson }, '导出 JSON'),
            h(
              'label',
              { className: 'zw-btn', style: { cursor: 'pointer' } },
              '导入 JSON',
              h('input', { type: 'file', accept: '.json', style: { display: 'none' }, onChange: handleImportJson }),
            ),
          ),
        ),
        pendingImport
          ? h(
              'div',
              { className: 'zw-warn-box', style: { marginBottom: 12 } },
              h('div', { style: { fontWeight: 700, marginBottom: 4 } }, `待导入配置预览：${pendingImport.title || '未命名方案'}（考试日：${pendingImport.examTarget?.examDate || '未指定'}）`),
              h('div', { className: 'zw-sub', style: { marginBottom: 8 } }, `包含 ${(pendingImport.courses || []).length} 门科目：${(pendingImport.courses || []).map((c) => `${c.code} ${c.name}`).join('、')}。确认覆盖将替换当前 study-profile.json（不会删除原 Markdown 笔记/卡片文件）。`),
              h(
                'div',
                { className: 'zw-row' },
                h('button', { type: 'button', className: 'zw-btn zw-btn-warn', disabled: busy, onClick: handleConfirmImport }, '确认覆盖当前学习方案'),
                h('button', { type: 'button', className: 'zw-btn', onClick: () => setPendingImport(null) }, '取消导入'),
              ),
            )
          : null,
        openMeta
          ? h(
              'form',
              { onSubmit: handleSaveMeta, style: { marginBottom: 12 } },
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h('input', { className: 'zw-input', value: title, onChange: (e) => { setTitle(e.target.value); setMetaDirty(true) }, placeholder: '方案标题', style: { flex: 2 } }),
                h('input', { className: 'zw-input', value: examLabel, onChange: (e) => { setExamLabel(e.target.value); setMetaDirty(true) }, placeholder: '考期标签', style: { flex: 1 } }),
              ),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h('span', { className: 'zw-sub' }, '计划起始：'),
                h('input', { className: 'zw-input', type: 'date', value: planStartDate, onChange: (e) => { setPlanStartDate(e.target.value); setMetaDirty(true) } }),
                h('span', { className: 'zw-sub' }, '考试日期：'),
                h('input', { className: 'zw-input', type: 'date', value: examDate, onChange: (e) => { setExamDate(e.target.value); setMetaDirty(true) } }),
              ),
              h('textarea', { className: 'zw-textarea', rows: 3, value: rulesText, onChange: (e) => { setRulesText(e.target.value); setMetaDirty(true) }, placeholder: '每行一条学习铁律', style: { marginBottom: 8 } }),
              h('button', { type: 'submit', className: 'zw-btn zw-btn-primary', disabled: busy }, '保存考期与铁律'),
            )
          : null,
        openCourses
          ? h(
              'div',
              { style: { marginBottom: 12 } },
              coursesDraft.map((c, idx) =>
                h(
                  'div',
                  { key: idx, className: 'zw-row', style: { marginBottom: 6 } },
                  h('input', { className: 'zw-input', value: c.code, disabled: Boolean(c._existing), title: c._existing ? '已有科目代码锁定以保护 SM-2/FSRS 复习进度' : '新科目代码', onChange: (e) => { setCoursesDirty(true); setCoursesDraft((list) => list.map((it, i) => (i === idx ? { ...it, code: e.target.value } : it))) }, placeholder: '代码', style: { width: 90 } }),
                  h('input', { className: 'zw-input', value: c.name, onChange: (e) => { setCoursesDirty(true); setCoursesDraft((list) => list.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))) }, placeholder: '科目名称', style: { flex: 1 } }),
                  h('input', { className: 'zw-input', type: 'number', value: c.credits, onChange: (e) => { setCoursesDirty(true); setCoursesDraft((list) => list.map((it, i) => (i === idx ? { ...it, credits: Number(e.target.value) || 0 } : it))) }, placeholder: '学分/分值', style: { width: 78 } }),
                  h('input', { className: 'zw-input', type: 'color', value: c.color || '#007AFF', onChange: (e) => { setCoursesDirty(true); setCoursesDraft((list) => list.map((it, i) => (i === idx ? { ...it, color: e.target.value } : it))) }, style: { width: 40, padding: 2 } }),
                  h('button', { type: 'button', className: 'zw-btn', disabled: coursesDraft.length <= 1, onClick: () => { setCoursesDirty(true); setCoursesDraft((list) => list.filter((_, i) => i !== idx)) } }, '删'),
                ),
              ),
              h(
                'div',
                { className: 'zw-row', style: { marginTop: 8 } },
                h('button', { type: 'button', className: 'zw-btn', onClick: () => { setCoursesDirty(true); setCoursesDraft((list) => [...list, { code: `SUBJ-${list.length + 1}`, name: '新科目', credits: 100, examTerm: '', color: '#007AFF', _existing: false }]) } }, '+ 添加科目'),
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy, onClick: handleSaveCourses }, '保存科目列表'),
              ),
            )
          : null,
        openAi
          ? h(
              'div',
              { style: { marginBottom: 8 } },
              h('textarea', { className: 'zw-textarea', rows: 2, value: aiGoal, onChange: (e) => setAiGoal(e.target.value), placeholder: '描述新考期目标与科目（生成草案后会先预览并支持微调，确认才替换旧配置）…', style: { marginBottom: 8 } }),
              h(
                'div',
                { className: 'zw-row', style: { marginBottom: 8 } },
                h(
                  'label',
                  { className: 'zw-row', style: { fontSize: 12.5 } },
                  h('span', { className: 'zw-sub' }, '目标考试日期（可选）：'),
                  h('input', { className: 'zw-input', type: 'date', value: aiExamDate, onChange: (e) => setAiExamDate(e.target.value) }),
                ),
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', disabled: busy || !aiGoal.trim(), onClick: handleAiGenerate }, busy ? 'AI 生成中…' : '生成新方案草案'),
              ),
              aiDraft
                ? h(
                    'div',
                    { className: 'zw-warn-box' },
                    h(
                      'div',
                      { className: 'zw-row', style: { marginBottom: 6 } },
                      h('input', { className: 'zw-input', value: aiDraft.title, onChange: (e) => setAiDraft((d) => ({ ...d, title: e.target.value })), style: { flex: 1 }, placeholder: '微调方案标题' }),
                      h('input', { className: 'zw-input', type: 'date', value: aiDraft.examTarget?.examDate || '', onChange: (e) => setAiDraft((d) => ({ ...d, examTarget: { ...d.examTarget, examDate: e.target.value } })) }),
                    ),
                    h('div', { className: 'zw-sub', style: { marginBottom: 8 } }, `科目：${(aiDraft.courses || []).map((c) => `${c.code} ${c.name} (${c.credits})`).join('、')}`),
                    h(
                      'div',
                      { className: 'zw-row' },
                      h('button', { type: 'button', className: 'zw-btn zw-btn-warn', disabled: busy, onClick: handleConfirmReplaceAiDraft }, '确认覆盖当前学习方案'),
                      h('button', { type: 'button', className: 'zw-btn', onClick: () => setAiDraft(null) }, '取消'),
                    ),
                  )
                : null,
            )
          : null,
      )
    }

    const ONBOARDING_GUIDE_KEY = 'study-workbench:onboarding-guide-dismissed'

    function getOnboardingGuideKey(root, profileId) {
      const scope = String(root || profileId || '').trim()
      return scope ? `${ONBOARDING_GUIDE_KEY}:${encodeURIComponent(scope)}` : ONBOARDING_GUIDE_KEY
    }

    function OnboardingGuideCard({ progress, dismissed, onDismiss, onJumpTab }) {
      if (dismissed) return null
      const p = progress || {}
      // P1-07: 导入资料、开微课或直接制卡均可满足起步条件
      const step1Done = (p.kbDocsCount || 0) > 0 || (p.lessonsCount || 0) > 0 || (p.cardsTotal || 0) > 0
      const step2Done = (p.completedLessonUnits || 0) > 0 || (p.cardsTotal || 0) > 0
      const step3Done = (p.quizCount || 0) > 0 || (p.studiedCards || 0) > 0
      const doneCount = (step1Done ? 1 : 0) + (step2Done ? 1 : 0) + (step3Done ? 1 : 0)
      const allDone = step1Done && step2Done && step3Done

      if (allDone) {
        return h(
          'div',
          {
            className: 'zw-card',
            style: {
              borderColor: 'rgba(48, 209, 88, 0.42)',
              background: 'var(--zw-green-soft)',
            },
          },
          h(
            'div',
            { className: 'zw-card-title' },
            h('span', null, '🎉 你完成了第一次学习！'),
            h('button', { type: 'button', className: 'zw-btn', onClick: onDismiss }, '收起成果卡'),
          ),
          h('div', { className: 'zw-sub', style: { marginBottom: 12 } }, '属于你的学习记录已经开始。系统将根据你的掌握情况自动安排智能复习，并持续聚焦你的薄弱知识点。'),
          h(
            'div',
            { className: 'zw-grid', style: { marginBottom: 0 } },
            h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, String(p.completedLessonUnits || 0)), h('div', { className: 'zw-kpi-label' }, '完成微课小节')),
            h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, String(p.studiedCards || 0)), h('div', { className: 'zw-kpi-label' }, '已复习记忆卡')),
            h('div', { className: 'zw-card', style: { marginBottom: 0 } }, h('div', { className: 'zw-kpi-val' }, p.latestQuizPct !== null && p.latestQuizPct !== undefined ? `${p.latestQuizPct}%` : '已达标'), h('div', { className: 'zw-kpi-label' }, p.latestQuizPct !== null && p.latestQuizPct !== undefined ? '最近测验正确率' : '检验成果达成')),
          ),
        )
      }

      const steps = [
        {
          done: step1Done,
          title: '1. 开始学习（有资料或没资料都能直接起步）',
          desc: '手头没有教材也没关系，直接输入一个想弄懂的知识点上第一节微课；已有讲义、考纲或拍照笔记，也可以先导入「学习资料」。',
          actions: [
            h('button', { key: 'lesson', type: 'button', className: 'zw-btn zw-btn-primary', onClick: () => onJumpTab('lessons') }, '输入知识点，开始第一节微课 →'),
            h('button', { key: 'kb', type: 'button', className: 'zw-btn', onClick: () => onJumpTab('kb') }, '导入我的学习资料'),
          ],
        },
        {
          done: step2Done,
          title: '2. 获取知识（学完一节微课，或生成第一张记忆卡）',
          desc: '把复杂知识拆成短小的记忆卡片，或在微课中完成随堂复述，把“看懂了”变成“记得住”。',
          actions: [
            h('button', { key: 'cards', type: 'button', className: 'zw-btn', onClick: () => onJumpTab('cards') }, '去制作/AI 拆记忆卡 →'),
          ],
        },
        {
          done: step3Done,
          title: '3. 检验成果（复习一张卡片，或做一次小测）',
          desc: '完成一次智能记忆复习或小测后，首页会自动识别你的薄弱知识点，并开始记录学习曲线。',
          actions: [
            h('button', { key: 'quiz', type: 'button', className: 'zw-btn', onClick: () => onJumpTab('quiz') }, '做一次小测 →'),
            h('button', { key: 'rev', type: 'button', className: 'zw-btn', onClick: () => onJumpTab('cards') }, '去复习卡片'),
          ],
        },
      ]

      return h(
        'div',
        { className: 'zw-card' },
        h(
          'div',
          { className: 'zw-card-title' },
          h('span', null, `🚀 3 步开启自主学习（${doneCount} / 3）`),
          h('button', { type: 'button', className: 'zw-btn', onClick: onDismiss }, '暂时隐藏'),
        ),
        h('div', { className: 'zw-sub', style: { marginBottom: 12 } }, '学习 → 记忆 → 测试 → 巩固：按下面三步体验一次完整学习节奏（随时可在「复盘与配置」中重新打开）。'),
        steps.map((st, idx) =>
          h(
            'div',
            {
              key: idx,
              className: 'zw-block',
              style: {
                cursor: 'default',
                opacity: st.done ? 0.65 : 1,
                alignItems: 'flex-start',
              },
            },
            h(
              'div',
              { style: { flex: 1, minWidth: 220 } },
              h('div', { style: { fontWeight: 600, marginBottom: 3 } }, `${st.done ? '✅ ' : '○ '}${st.title}`),
              h('div', { className: 'zw-sub', style: { marginTop: 0 } }, st.desc),
            ),
            st.done
              ? h('span', { className: 'zw-pill zw-status-mastered' }, '已完成')
              : h('div', { className: 'zw-row' }, ...st.actions),
          ),
        ),
      )
    }

    function WorkbenchPage() {
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [tab, setTab] = useState('today')
      const guideKey = getOnboardingGuideKey(data?.root, data?.profile?.profileId)
      const [guideDismissed, setGuideDismissed] = useState(false)
      useEffect(() => {
        try {
          setGuideDismissed(window.localStorage.getItem(guideKey) === '1')
        } catch {
          setGuideDismissed(false)
        }
      }, [guideKey])
      const setGuideHidden = useCallback((hidden) => {
        setGuideDismissed(hidden)
        try {
          if (hidden) window.localStorage.setItem(guideKey, '1')
          else window.localStorage.removeItem(guideKey)
        } catch {
          // ignore
        }
      }, [guideKey])
      const [lessonSeed, setLessonSeed] = useState({})
      const [quizSeed, setQuizSeed] = useState({ courseCode: '', topic: '', seq: 0 })
      function launchLesson(seed) {
        setLessonSeed(seed)
        switchTab('lessons')
      }
      function launchQuiz(seed) {
        setQuizSeed((prev) => ({ courseCode: seed?.courseCode || '', topic: seed?.topic || '', seq: prev.seq + 1 }))
        switchTab('quiz')
        flash(`已为你预选「${seed?.topic || '本节'}」对应科目的 5 题小测，点击开始即可检验！`)
      }
      const [cardDrillFilter, setCardDrillFilter] = useState({ course: '', tag: '', includeAll: false, seq: 0 })
      const [refreshTick, setRefreshTick] = useState(0)
      const [toast, setToast] = useState('')
      const toastTimerRef = useRef(null)

      const switchTab = useCallback((nextTab) => {
        stopSpeech()
        setTab(nextTab)
      }, [])

      const handleDrillTopic = useCallback((topic) => {
        if (!topic) return
        stopSpeech()
        setCardDrillFilter((prev) => ({
          course: topic.courseCode || '',
          tag: topic.tag || '',
          includeAll: (topic.dueCount ?? 0) === 0,
          seq: prev.seq + 1,
        }))
        setTab('cards')
      }, [])

      // 提升专注计时器状态到顶层，切 Tab 不丢失（解决 P1-11）
      const [timer, setTimer] = useState({
        mode: 'pomodoro',
        courseCode: 'GENERAL',
        note: '',
        running: false,
        startedAt: null,
        accumulatedSec: 0,
        autoSubmitted: false,
      })
      const [nowMs, setNowMs] = useState(Date.now())
      const [savingFocus, setSavingFocus] = useState(false)

      const [newDlTitle, setNewDlTitle] = useState('')
      const [newDlDate, setNewDlDate] = useState('')
      const [newDlCat, setNewDlCat] = useState('other')
      const [editingDl, setEditingDl] = useState(null)
      const [prefSaving, setPrefSaving] = useState(false)
      const overviewReqSeqRef = useRef(0)
      const prefVersionRef = useRef(0)

      const flash = useCallback((msg) => {
        setToast(msg)
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
        toastTimerRef.current = setTimeout(() => setToast(''), 2600)
      }, [])

      const load = useCallback(async () => {
        const reqId = ++overviewReqSeqRef.current
        const prefVerAtStart = prefVersionRef.current
        setLoading(true)
        setError(null)
        try {
          const d = await apiFetch('/overview')
          if (reqId !== overviewReqSeqRef.current) return
          setData((prev) => {
            if (prev && prefVersionRef.current > prefVerAtStart) {
              return { ...d, preferences: prev.preferences }
            }
            return d
          })
          if (d?.profile?.courses?.[0]?.code) {
            setTimer((t) => (t.courseCode === 'GENERAL' ? { ...t, courseCode: d.profile.courses[0].code } : t))
          }
        } catch (err) {
          if (reqId !== overviewReqSeqRef.current) return
          setError(err.message)
        } finally {
          if (reqId === overviewReqSeqRef.current) setLoading(false)
        }
      }, [])

      const loadAfterMutation = useCallback(async () => {
        await load()
        setRefreshTick((n) => n + 1)
        emitWorkbenchUpdated()
      }, [load])

      const handleUpdatePreferences = useCallback(
        async (patch, okMsg) => {
          if (prefSaving) return false
          const myPrefVer = ++prefVersionRef.current
          setPrefSaving(true)
          try {
            const res = await apiFetch('/preferences', {
              method: 'PUT',
              body: JSON.stringify(patch),
            })
            if (myPrefVer === prefVersionRef.current) {
              setData((prev) => (prev ? { ...prev, preferences: res.preferences } : prev))
            }
            emitWorkbenchUpdated()
            if (okMsg) flash(okMsg)
            return true
          } catch (err) {
            flash(`保存偏好失败：${err.message}`)
            return false
          } finally {
            setPrefSaving(false)
          }
        },
        [prefSaving, flash],
      )

      const handleManualRefresh = useCallback(async () => {
        await load()
        setRefreshTick((n) => n + 1)
      }, [load])

      useEffect(() => {
        load()
        const onVisible = () => {
          if (document.visibilityState === 'visible') {
            load()
            setRefreshTick((n) => n + 1)
          }
        }
        document.addEventListener('visibilitychange', onVisible)
        return () => {
          document.removeEventListener('visibilitychange', onVisible)
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
        }
      }, [load])

      useEffect(() => {
        if (!timer.running) return undefined
        const id = setInterval(() => setNowMs(Date.now()), 500)
        return () => clearInterval(id)
      }, [timer.running])

      const rawElapsedSec = timer.running && timer.startedAt
        ? timer.accumulatedSec + Math.max(0, Math.floor((nowMs - timer.startedAt) / 1000))
        : timer.accumulatedSec
      const elapsedSec = timer.mode === 'pomodoro' ? Math.min(POMODORO_SEC, rawElapsedSec) : rawElapsedSec

      const handleSaveFocus = useCallback(async (isAuto) => {
        if (savingFocus) return
        const mins = timer.mode === 'pomodoro' && isAuto ? 25 : Math.max(1, Math.round(elapsedSec / 60))
        setSavingFocus(true)
        try {
          await apiFetch('/today/focus', {
            method: 'POST',
            body: JSON.stringify({ courseCode: timer.courseCode, mode: timer.mode, minutes: mins, note: timer.note }),
          })
          setTimer((t) => ({ ...t, running: false, startedAt: null, accumulatedSec: 0, note: '', autoSubmitted: isAuto }))
          flash(isAuto ? '番茄钟 25 分钟完成，已自动记录打卡！' : `已记录 ${mins} 分钟专注学习`)
          await loadAfterMutation()
        } catch (err) {
          setTimer((t) => ({ ...t, running: false, startedAt: null, accumulatedSec: elapsedSec }))
          flash(`专注记录失败（时长已保留，可重试）：${err.message}`)
        } finally {
          setSavingFocus(false)
        }
      }, [savingFocus, timer.mode, timer.courseCode, timer.note, elapsedSec, flash, loadAfterMutation])

      // 番茄钟自然结束时自动停止并仅上报一次（解决 P1-11）
      useEffect(() => {
        if (timer.running && timer.mode === 'pomodoro' && rawElapsedSec >= POMODORO_SEC && !timer.autoSubmitted) {
          setTimer((t) => ({ ...t, running: false, startedAt: null, accumulatedSec: POMODORO_SEC, autoSubmitted: true }))
          void handleSaveFocus(true)
        }
      }, [timer.running, timer.mode, timer.autoSubmitted, rawElapsedSec, handleSaveFocus])

      async function handleToggleOvertime() {
        try {
          const next = !data.today.overtimeMode
          await apiFetch('/today/overtime', { method: 'POST', body: JSON.stringify({ date: data.today.date, enabled: next }) })
          flash(next ? '已切换为加班 30 分钟保底模式' : '已恢复常规课表')
          await loadAfterMutation()
        } catch (err) {
          flash(`切换失败：${err.message}`)
        }
      }

      async function handleToggleBlock(block) {
        try {
          await apiFetch('/today/checkin', { method: 'POST', body: JSON.stringify({ date: data.today.date, blockId: block.id, done: !block.done }) })
          await loadAfterMutation()
        } catch (err) {
          flash(`打卡失败：${err.message}`)
        }
      }

      async function handleAddDeadline(e) {
        e.preventDefault()
        if (!newDlTitle.trim() || !newDlDate.trim()) return
        try {
          const nextList = [
            ...(data.profile.deadlines || []),
            { id: `dl-${Date.now()}`, title: newDlTitle.trim(), date: newDlDate.trim(), category: newDlCat, source: '工作台手动添加', action: '' },
          ]
          await apiFetch('/profile/deadlines', { method: 'PUT', body: JSON.stringify({ deadlines: nextList }) })
          setNewDlTitle('')
          setNewDlDate('')
          flash('已新增时间窗提醒')
          await load()
        } catch (err) {
          flash(`新增时间窗失败：${err.message}`)
        }
      }

      async function handleSaveEditedDeadline(e) {
        e.preventDefault()
        if (!editingDl || !editingDl.title.trim() || !editingDl.date.trim()) return
        try {
          const nextList = (data.profile.deadlines || []).map((d) => (d.id === editingDl.id ? editingDl : d))
          await apiFetch('/profile/deadlines', { method: 'PUT', body: JSON.stringify({ deadlines: nextList }) })
          setEditingDl(null)
          flash('已保存时间窗修改')
          await load()
        } catch (err) {
          flash(`保存失败：${err.message}`)
        }
      }

      async function handleDeleteDeadline(id) {
        try {
          const nextList = (data.profile.deadlines || []).filter((d) => d.id !== id)
          await apiFetch('/profile/deadlines', { method: 'PUT', body: JSON.stringify({ deadlines: nextList }) })
          flash('已删除时间窗')
          await load()
        } catch (err) {
          flash(`删除失败：${err.message}`)
        }
      }

      const wrap = (...children) =>
        h(
          'div',
          { className: 'zw-page' },
          h('div', { className: 'zw-root' }, ...children),
          toast ? h('div', { className: 'zw-toast', role: 'status', 'aria-live': 'polite' }, toast) : null,
        )

      if (loading && !data) return wrap('正在加载学习工作台…')

      if (error) {
        return wrap(
          h('div', { className: 'zw-error' }, h('strong', null, '加载失败：'), error),
          h('button', { className: 'zw-btn', style: { marginTop: 12 }, onClick: handleManualRefresh }, '重试'),
        )
      }

      if (!data?.initialized) {
        return wrap(
          h(ProfileOnboardingCard, {
            root: data?.root,
            onInitialized: async () => {
              await handleManualRefresh()
              emitWorkbenchUpdated()
            },
            onNotify: flash,
          }),
        )
      }

      const { profile, today } = data
      currentExternalTtsMode = data.preferences?.ttsConfig?.mode === 'external' ? 'external' : 'browser'

      return wrap(
        h(
          'div',
          { className: 'zw-header' },
          h(
            'div',
            null,
            h('h1', { className: 'zw-title' }, profile.title),
            h('div', { className: 'zw-sub' }, `${today.date} · ${today.weekdayCN} · 第 W${today.weekNo} 周 · 距 ${profile.examTarget.label} 还有 ${today.daysToExam} 天`),
          ),
          h('button', { className: 'zw-btn', onClick: handleManualRefresh }, T('refresh')),
        ),
        h(WarningsBox, { warnings: data.warnings }),
        h(
          'div',
          { className: 'zw-tabs' },
          [
            ['today', T('tabToday')],
            ['lessons', '🎓 课程精讲'],
            ['cards', `${T('tabCards')} (${data.reviewSummary?.dueToday ?? 0})`],
            ['mistakes', `${T('tabMistakes')} (待复盘 ${data.mistakesSummary?.pending ?? 0})`],
            ['quiz', T('tabQuiz')],
            ['kb', T('tabKb')],
            ['plan', T('tabPlan')],
          ].map(([key, label]) =>
            h('button', { key, className: `zw-tab ${tab === key ? 'active' : ''}`, onClick: () => switchTab(key) }, label),
          ),
        ),
        tab === 'today'
          ? h(
              'div',
              null,
              h(OnboardingGuideCard, {
                progress: data.onboardingProgress,
                dismissed: guideDismissed,
                onDismiss: () => setGuideHidden(true),
                onJumpTab: switchTab,
              }),
              h(
                'div',
                { className: 'zw-grid' },
                h('div', { className: 'zw-card' }, h('div', { className: 'zw-kpi-val' }, `${today.daysToExam} 天`), h('div', { className: 'zw-kpi-label' }, `距离 ${profile.examTarget.label}`)),
                h('div', { className: 'zw-card' }, h('div', { className: 'zw-kpi-val' }, `${today.doneCount} / ${today.totalCount}`), h('div', { className: 'zw-kpi-label' }, `今日打卡 (${today.completionRate}%) · 本周 ${today.weekCompletionRate}%`)),
                h('div', { className: 'zw-card' }, h('div', { className: 'zw-kpi-val' }, `${today.focusMinutes} 分钟`), h('div', { className: 'zw-kpi-label' }, `今日专注 · 本周 ${today.weekFocusMinutes} 分钟`)),
                h('div', { className: 'zw-card' }, h('div', { className: 'zw-kpi-val' }, `${today.streakDays} 天`), h('div', { className: 'zw-kpi-label' }, `连续打卡 · 本周活跃 ${today.weekActiveDays} 天`)),
              ),
              h(
                'div',
                { className: 'zw-card' },
                h(
                  'div',
                  { className: 'zw-card-title' },
                  h('span', null, '我的薄弱知识点（按最弱考点排序）'),
                  h(
                    'span',
                    { className: 'zw-pill' },
                    `已学覆盖率 ${data.masterySummary?.overall?.coveragePct ?? 0}% (${data.masterySummary?.overall?.studiedCards ?? 0}/${data.masterySummary?.overall?.totalCards ?? 0})`,
                  ),
                ),
                (data.masterySummary?.weakestTopics || []).length === 0
                  ? h(
                      'div',
                      { className: 'zw-row', style: { justifyContent: 'space-between' } },
                      h('p', { className: 'zw-sub', style: { margin: 0, flex: 1 } }, '还没有复习记录。去「卡片复习」完成几张记忆卡后，这里会自动帮你找出最薄弱的知识点。'),
                      h('button', { type: 'button', className: 'zw-btn', onClick: () => switchTab('cards') }, '去卡片复习 →'),
                    )
                  : (data.masterySummary?.weakestTopics || []).map((t) => {
                      const tone = scoreToneClass(t.weakestScore)
                      return h(
                        'div',
                        { key: `${t.courseCode}-${t.tag}`, className: 'zw-weak-row' },
                        h(
                          'div',
                          { className: 'zw-row' },
                          h('span', { className: `zw-pill zw-score-${tone}` }, `短板 ${t.weakestScore} 分`),
                          h('strong', null, `${t.courseName} · ${t.tag}`),
                          h('span', { className: 'zw-sub' }, `已学 ${t.studiedCount}/${t.totalCount}（覆盖 ${t.coveragePct}%）· 薄弱 ${t.weakCardCount} 张 · 到期 ${t.dueCount} 张`),
                        ),
                        h('button', { type: 'button', className: 'zw-btn', onClick: () => launchLesson({ source: 'weakest', courseCode: t.courseCode, topic: t.tag }) }, '🎓 微课重学'),
                        h('button', { type: 'button', className: 'zw-btn', onClick: () => handleDrillTopic(t) }, '定向刷此考点'),
                      )
                    }),
              ),
              h(
                'div',
                { className: 'zw-card' },
                h(
                  'div',
                  { className: 'zw-card-title' },
                  h('span', null, today.overtimeMode ? '今日任务（加班 30 分钟保底模式）' : '今日学习任务'),
                  h('button', { className: `zw-btn ${today.overtimeMode ? 'zw-btn-warn' : ''}`, onClick: handleToggleOvertime }, today.overtimeMode ? '关闭加班保底' : '切换加班 30 分钟保底'),
                ),
                today.blocks.length === 0
                  ? h('p', { className: 'zw-sub' }, '今天没有排课，好好休息。')
                  : today.blocks.map((b) =>
                      h(
                        'div',
                        { key: b.id, className: `zw-block ${b.done ? 'done' : ''}`, onClick: () => handleToggleBlock(b) },
                        h(
                          'div',
                          { className: 'zw-row' },
                          h('input', { type: 'checkbox', checked: b.done, readOnly: true }),
                          h('strong', null, b.title),
                          h('span', { className: 'zw-pill' }, b.courseCode),
                        ),
                        h('span', { className: 'zw-sub' }, `${b.time || ''} · ${b.minutes} 分钟`),
                      ),
                    ),
              ),
              h(FocusTimerCard, { courses: profile.courses, timer, setTimer, elapsedSec, onSave: handleSaveFocus, saving: savingFocus }),
            )
          : null,
        tab === 'lessons' ? h(LessonsTab, { courses: profile.courses, initial: lessonSeed, weakest: data.masterySummary?.weakestTopics || [], onNotify: flash, onOverviewChanged: loadAfterMutation, onLaunchQuiz: launchQuiz }) : null,
        tab === 'cards'
          ? h(CardsReviewTab, { courses: profile.courses, reviewEngine: profile.reviewEngine || 'sm2', initialFilter: cardDrillFilter, refreshTick, onNotify: flash, onOverviewChanged: loadAfterMutation })
          : null,
        tab === 'mistakes'
          ? h(MistakesTab, { courses: profile.courses, refreshTick, onNotify: flash, onOverviewChanged: loadAfterMutation, onJumpQuiz: () => switchTab('quiz') })
          : null,
        tab === 'quiz'
          ? h(MockExamTab, {
              courses: profile.courses,
              quizWrongImportMode: data.preferences?.quizWrongImportMode || 'confirm',
              quizSeed,
              refreshTick,
              onNotify: flash,
              onOverviewChanged: loadAfterMutation,
              onJumpKb: () => setTab('kb'),
            })
          : null,
        tab === 'kb'
          ? h(KnowledgeBaseTab, { onLesson: launchLesson, courses: profile.courses, refreshTick, onNotify: flash, onOverviewChanged: loadAfterMutation })
          : null,
        tab === 'plan'
          ? h(
              'div',
              null,
              h(AnalyticsDashboardCard, { courses: profile.courses, refreshTick, onNotify: flash }),
              h(ProfileConfigEditor, { profile, onSaved: loadAfterMutation, onNotify: flash }),
              h(
                'div',
                { className: 'zw-card' },
                h('div', { className: 'zw-card-title' }, '在考科目 · 掌握度与覆盖率'),
                h(
                  'div',
                  { className: 'zw-grid' },
                  (data.coursesSummary || profile.courses).map((c) => {
                    const m = c.mastery
                    const weakest = m?.weakestScore ?? null
                    const tone = scoreToneClass(weakest)
                    const cov = m?.coveragePct ?? 0
                    return h(
                      'div',
                      { key: c.code, className: 'zw-card', style: { marginBottom: 0, display: 'flex', flexDirection: 'column' } },
                      h(
                        'div',
                        { style: { marginBottom: 12 } },
                        h('div', { style: { fontWeight: 600, marginBottom: 4, lineHeight: 1.35 } }, `${c.code} ${c.name}`),
                        h('div', { className: 'zw-sub', style: { marginTop: 0 } }, `${c.credits} 学分 · ${c.examTerm} · 卡片 ${c.cardsTotal ?? 0} 张（到期 ${c.dueToday ?? 0}）· 待复盘错题 ${c.mistakesPending ?? 0}`),
                      ),
                      h(
                        'div',
                        { style: { marginTop: 'auto' } },
                        h(
                          'div',
                          { style: { marginBottom: 10 } },
                          h(
                            'div',
                            { className: 'zw-row', style: { justifyContent: 'space-between', flexWrap: 'nowrap', fontSize: 12, gap: 6 } },
                            h('span', { style: { whiteSpace: 'nowrap' } }, '最弱考点'),
                            h('strong', { style: { whiteSpace: 'nowrap' } }, weakest === null ? '暂无已学卡' : `${weakest} 分`),
                          ),
                          h(
                            'div',
                            { className: 'zw-bar-track' },
                            h('div', { className: `zw-bar-fill zw-bar-${tone || 'cov'}`, style: { width: `${weakest === null ? 0 : weakest}%` } }),
                          ),
                        ),
                        h(
                          'div',
                          { style: { marginBottom: m?.weakestTag ? 8 : 0 } },
                          h(
                            'div',
                            { className: 'zw-row', style: { justifyContent: 'space-between', flexWrap: 'nowrap', fontSize: 12, gap: 6 } },
                            h('span', { style: { whiteSpace: 'nowrap' } }, '学习覆盖率'),
                            h('strong', { style: { whiteSpace: 'nowrap' } }, `${cov}% (${m?.studiedCount ?? 0}/${m?.totalCount ?? 0})`),
                          ),
                          h(
                            'div',
                            { className: 'zw-bar-track' },
                            h('div', { className: 'zw-bar-fill zw-bar-cov', style: { width: `${cov}%` } }),
                          ),
                        ),
                        m?.weakestTag
                          ? h(
                              'div',
                              { className: 'zw-row', style: { justifyContent: 'space-between', marginTop: 8 } },
                              h('span', { className: 'zw-sub', style: { marginTop: 0 } }, `薄弱：${m.weakestTag}`),
                              h('button', { type: 'button', className: 'zw-btn', onClick: () => handleDrillTopic({ courseCode: c.code, tag: m.weakestTag, dueCount: m.weakestDueCount ?? 0 }) }, '攻克薄弱点'),
                            )
                          : null,
                      ),
                    )
                  }),
                ),
              ),
              h(
                'div',
                { className: 'zw-card' },
                h('div', { className: 'zw-card-title' }, '助教与学习偏好设置'),
                h(
                  'div',
                  { className: 'zw-block', style: { cursor: 'default' } },
                  h(
                    'div',
                    null,
                    h('strong', null, 'AI 助教讲解风格'),
                    h('div', { className: 'zw-sub' }, '作用于今日快捷指令与知识库提炼/出题，不影响拆卡与 OCR 排版格式'),
                  ),
                  h(
                    'div',
                    { className: 'zw-style-group' },
                    TUTOR_STYLE_OPTIONS.map(([key, label, desc]) =>
                      h(
                        'button',
                        {
                          key,
                          type: 'button',
                          title: desc,
                          className: `zw-style-btn ${(data.preferences?.tutorStyle || 'direct') === key ? 'active' : ''}`,
                          onClick: () => handleUpdatePreferences({ tutorStyle: key }, `助教风格已切换为「${label}」`),
                        },
                        label,
                      ),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'zw-block', style: { cursor: 'default' } },
                  h(
                    'div',
                    null,
                    h('strong', null, '模拟测验错题入库方式'),
                    h('div', { className: 'zw-sub' }, '可选择交卷判错后自动写入错题本，或在结算页勾选确认后批量入库'),
                  ),
                  h(
                    'div',
                    { className: 'zw-style-group' },
                    [
                      ['confirm', '结算页确认后入库'],
                      ['auto', '判错自动入库'],
                    ].map(([key, label]) =>
                      h(
                        'button',
                        {
                          key,
                          type: 'button',
                          className: `zw-style-btn ${(data.preferences?.quizWrongImportMode || 'confirm') === key ? 'active' : ''}`,
                          onClick: () => handleUpdatePreferences({ quizWrongImportMode: key }, `测验错题入库方式已设为「${label}」`),
                        },
                        label,
                      ),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'zw-block', style: { cursor: 'default', marginBottom: 0 } },
                  h(
                    'div',
                    null,
                    h('strong', null, '打开 DSH 时自动进入学习工作台（专注首页）'),
                    h('div', { className: 'zw-sub' }, '每次新开 DSH 自动切入工作台一次减少干扰；本会话手动切回对话页后绝不再拉回'),
                  ),
                  h(
                    'div',
                    { className: 'zw-style-group' },
                    [
                      [true, '开启'],
                      [false, '关闭'],
                    ].map(([val, label]) =>
                      h(
                        'button',
                        {
                          key: String(val),
                          type: 'button',
                          className: `zw-style-btn ${(data.preferences?.openWorkbenchOnStart !== false) === val ? 'active' : ''}`,
                          onClick: () => handleUpdatePreferences({ openWorkbenchOnStart: val }, val ? '已开启专注首页模式（下次打开 DSH 自动直达工作台）' : '已关闭启动自动进入工作台'),
                        },
                        label,
                      ),
                    ),
                  ),
                ),
                h(
                  'div',
                  { className: 'zw-block', style: { cursor: 'default' } },
                  h(
                    'div',
                    null,
                    h('strong', null, '首页新手起步引导'),
                    h('div', { className: 'zw-sub' }, '隐藏后可随时在这里重新打开，查看 3 步学习指引与首次学习成果'),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'zw-btn',
                      onClick: () => {
                        setGuideHidden(false)
                        switchTab('today')
                        flash('已重新显示首页新手引导')
                      },
                    },
                    guideDismissed ? '重新显示新手引导' : '前往首页查看',
                  ),
                ),
                h(ExternalTtsSettingsBlock, {
                  ttsConfig: data.preferences?.ttsConfig,
                  onSave: handleUpdatePreferences,
                  onNotify: flash,
                }),
              ),
              h(ScheduleEditor, { profile, onSaved: load, onNotify: flash }),
              h(
                'div',
                { className: 'zw-card' },
                h('div', { className: 'zw-card-title' }, '考期与报名时间窗'),
                (today.deadlines || []).map((dl) =>
                  editingDl && editingDl.id === dl.id
                    ? h(
                        'form',
                        { key: dl.id, className: 'zw-block', style: { cursor: 'default' }, onSubmit: handleSaveEditedDeadline },
                        h('input', { className: 'zw-input', value: editingDl.title, onChange: (e) => setEditingDl({ ...editingDl, title: e.target.value }), style: { flex: 1 } }),
                        h('input', { className: 'zw-input', type: 'date', value: editingDl.date, onChange: (e) => setEditingDl({ ...editingDl, date: e.target.value }) }),
                        h(
                          'select',
                          { className: 'zw-input', value: editingDl.category, onChange: (e) => setEditingDl({ ...editingDl, category: e.target.value }) },
                          h('option', { value: 'exam' }, '考试'),
                          h('option', { value: 'register' }, '报名'),
                          h('option', { value: 'english' }, '英语'),
                          h('option', { value: 'credit' }, '助学/学分'),
                          h('option', { value: 'other' }, '其他'),
                        ),
                        h('button', { className: 'zw-btn zw-btn-primary', type: 'submit' }, '保存'),
                        h('button', { className: 'zw-btn', type: 'button', onClick: () => setEditingDl(null) }, '取消'),
                      )
                    : h(
                        'div',
                        { key: dl.id, className: 'zw-block', style: { cursor: 'default' } },
                        h('div', null, h('strong', null, dl.title), h('div', { className: 'zw-sub' }, `${dl.date} · 剩余 ${dl.daysLeft} 天`)),
                        h(
                          'div',
                          { className: 'zw-row' },
                          h('button', { className: 'zw-btn', onClick: () => setEditingDl({ id: dl.id, title: dl.title, date: dl.date, category: dl.category, source: dl.source || '', action: dl.action || '' }) }, '编辑'),
                          h('button', { className: 'zw-btn', onClick: () => handleDeleteDeadline(dl.id) }, '删除'),
                        ),
                      ),
                ),
                h(
                  'form',
                  { className: 'zw-row', style: { marginTop: 12 }, onSubmit: handleAddDeadline },
                  h('input', { className: 'zw-input', placeholder: '事件标题', value: newDlTitle, onChange: (e) => setNewDlTitle(e.target.value), style: { flex: 1 } }),
                  h('input', { className: 'zw-input', type: 'date', value: newDlDate, onChange: (e) => setNewDlDate(e.target.value) }),
                  h(
                    'select',
                    { className: 'zw-input', value: newDlCat, onChange: (e) => setNewDlCat(e.target.value) },
                    h('option', { value: 'exam' }, '考试'),
                    h('option', { value: 'register' }, '报名'),
                    h('option', { value: 'english' }, '英语'),
                    h('option', { value: 'credit' }, '助学/学分'),
                    h('option', { value: 'other' }, '其他'),
                  ),
                  h('button', { className: 'zw-btn zw-btn-primary', type: 'submit' }, '新增时间窗'),
                ),
              ),
              h(
                'div',
                { className: 'zw-card' },
                h('div', { className: 'zw-card-title' }, '学习铁律与工作区信息'),
                h('div', { className: 'zw-row' }, (profile.rules || []).map((r, i) => h('span', { key: i, className: 'zw-pill' }, r))),
                h('div', { className: 'zw-sub', style: { marginTop: 10 } }, `工作区根目录：${data.root}`),
              ),
            )
          : null,
      )
    }

    function findWorkbenchPanelButton() {
      const navRoots = document.querySelectorAll('aside, nav, [role="navigation"]')
      for (const navRoot of navRoots) {
        const btn = navRoot.querySelector(`button[data-panel-id="${PANEL_ID}"], button[aria-label="${T('panel')}"], button[title="${T('panel')}"]`)
        if (btn && !btn.disabled && btn.offsetParent !== null && typeof btn.click === 'function') {
          return btn
        }
      }
      const byPanel = document.querySelector(`button[data-panel-id="${PANEL_ID}"]`)
      if (byPanel && !byPanel.disabled && byPanel.offsetParent !== null && typeof byPanel.click === 'function') {
        return byPanel
      }
      return null
    }

    let dockRequest = null
    let lastDockFetch = 0
    const dockListeners = new Set()

    function requestDockSummary(afterMutation = false) {
      // 写操作后必须重新读取，旧请求即使晚返回也不能覆盖新数据。
      if (dockRequest && !afterMutation) return dockRequest
      lastDockFetch = Date.now()
      const request = apiFetch('/dock-summary').then((data) => {
        if (request === dockRequest) {
          for (const notify of dockListeners) notify(data)
        }
        return data
      }).finally(() => {
        if (request === dockRequest) dockRequest = null
      })
      dockRequest = request
      return request
    }

    function refreshDockSummary() {
      requestDockSummary().catch(() => {})
    }

    function onDockUpdated() {
      requestDockSummary(true).catch(() => {})
    }

    function onDockVisible() {
      if (document.visibilityState === 'visible' && Date.now() - lastDockFetch >= 30000) refreshDockSummary()
    }

    function useDockSummary() {
      const [summary, setSummary] = useState(null)
      useEffect(() => {
        dockListeners.add(setSummary)
        if (dockListeners.size === 1) {
          window.addEventListener('study-workbench:updated', onDockUpdated)
          document.addEventListener('visibilitychange', onDockVisible)
        }
        refreshDockSummary()
        return () => {
          dockListeners.delete(setSummary)
          if (!dockListeners.size) {
            window.removeEventListener('study-workbench:updated', onDockUpdated)
            document.removeEventListener('visibilitychange', onDockVisible)
          }
        }
      }, [])
      return summary
    }

    function ComposerDockCapsule(slotProps) {
      const summary = useDockSummary()
      const [openPopover, setOpenPopover] = useState(false)
      const [copyTip, setCopyTip] = useState('')
      const [dockFallback, setDockFallback] = useState('')
      const [copying, setCopying] = useState(false)

      if (!summary || !summary.initialized) return null

      function tryOpenWorkbenchPanel() {
        try {
          if (typeof slotProps?.openPanel === 'function') {
            const ret = slotProps.openPanel(PANEL_ID)
            if (ret !== false) return true
          }
          if (typeof slotProps?.onSelectPanel === 'function') {
            const ret = slotProps.onSelectPanel(PANEL_ID)
            if (ret !== false) return true
          }
          const button = findWorkbenchPanelButton()
          if (button) {
            button.click()
            return true
          }
        } catch {
          // fallback to popover
        }
        return false
      }

      function handleCapsuleClick() {
        if (!tryOpenWorkbenchPanel()) {
          setOpenPopover((v) => !v)
        }
      }

      async function handleQuickPrompt() {
        setCopying(true)
        setDockFallback('')
        setCopyTip('')
        try {
          const res = await apiFetch('/prompts/build', {
            method: 'POST',
            body: JSON.stringify({ action: 'teach_today' }),
          })
          const ok = await copyText(res.prompt)
          setDockFallback(ok ? '' : res.prompt)
          setCopyTip(ok ? '已复制今日考点指令，直接粘贴发送' : '')
          setTimeout(() => setCopyTip(''), 2500)
        } catch {
          setCopyTip('生成失败')
          setTimeout(() => setCopyTip(''), 2000)
        } finally {
          setCopying(false)
        }
      }

      const styleMeta = TUTOR_STYLE_OPTIONS.find(([k]) => k === summary.tutorStyle)
      const tip = `学习工作台 · 到期 ${summary.dueToday} 张卡 · 连续打卡 ${summary.streakDays} 天 · 待复盘错题 ${summary.mistakesPending} 道 · 今日专注 ${summary.focusMinutesToday} 分钟 · 风格：${styleMeta ? styleMeta[1] : '直讲'}`

      return h(
        'div',
        { className: 'zw-dock-wrap' },
        h(
          'button',
          { type: 'button', className: 'zw-dock-pill', title: tip, onClick: handleCapsuleClick },
          h(MarkIcon, { size: 13 }),
          h('span', null, `到期 ${summary.dueToday} 卡 · 连打 ${summary.streakDays} 天`),
        ),
        openPopover
          ? h(
              'div',
              { className: 'zw-dock-popover' },
              h(
                'div',
                { className: 'zw-row', style: { justifyContent: 'space-between', marginBottom: 8 } },
                h('strong', null, T('title')),
                h('button', { type: 'button', className: 'zw-btn', style: { padding: '2px 7px', fontSize: 11.5 }, onClick: () => setOpenPopover(false) }, '关闭'),
              ),
              h('div', { style: { marginBottom: 4 } }, `到期背诵卡：${summary.dueToday} 张`),
              h('div', { style: { marginBottom: 4 } }, `连续打卡：${summary.streakDays} 天 · 今日专注 ${summary.focusMinutesToday} 分钟`),
              h('div', { style: { marginBottom: 8 } }, `待复盘错题：${summary.mistakesPending} 道 · 助教：${styleMeta ? styleMeta[1] : '直讲'}`),
              h(
                'div',
                { className: 'zw-row' },
                h('button', { type: 'button', className: 'zw-btn zw-btn-primary', style: { fontSize: 12 }, disabled: copying, onClick: handleQuickPrompt }, '复制今日助教指令'),
                h('button', { type: 'button', className: 'zw-btn', style: { fontSize: 12 }, onClick: refreshDockSummary }, '刷新'),
              ),
              copyTip ? h('div', { className: 'zw-sub', style: { marginTop: 6, color: 'var(--zw-accent)' } }, copyTip) : null,
              h(ManualCopy, { text: dockFallback }),
            )
          : null,
      )
    }

    function SidebarBadgeIcon() {
      const summary = useDockSummary()
      const due = summary?.initialized ? Number(summary.dueToday || 0) : 0
      const tip = summary?.initialized
        ? `${T('panel')} · 到期 ${due} 卡 · 连打 ${summary.streakDays || 0} 天`
        : T('panel')

      return h(
        'span',
        { className: 'zw-side-icon-wrap', title: tip },
        h(MarkIcon, { size: 22 }),
        due > 0 ? h('span', { className: 'zw-side-badge' }, due > 99 ? '99+' : String(due)) : null,
      )
    }

    function WrappedWorkbenchPage() {
      return h(WorkbenchErrorBoundary, null, h(WorkbenchPage))
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'study-workbench: dictionaries')
      ctx.effect(() => {
        injectCss()
        return () => {
          const tag = document.querySelector('style[data-plugin-css="study-workbench/panel.css"]')
          if (tag) tag.remove()
        }
      }, 'study-workbench: css')

      try {
        say = ctx.locale.bind(NS)
      } catch {
        say = (k) => zh[k] || k
      }

      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, WrappedWorkbenchPage))
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL_ID, order: 62, label: () => T('panel'), locale: NS },
          () => h(WorkbenchErrorBoundary, null, h(SidebarBadgeIcon)),
        ),
      )
      try {
        ctx.slots.inject('conversation.composer.dock', () => {
          try {
            return ctx.slots.register(
              { name: 'conversation.composer.dock', key: PANEL_ID, id: PANEL_ID, order: 62, locale: NS },
              (props) => h(WorkbenchErrorBoundary, null, h(ComposerDockCapsule, props || {})),
            )
          } catch {
            return undefined
          }
        })
      } catch {
        // 宿主不支持 conversation.composer.dock 槽位时静默降级
      }

      // 专注首页模式：新开 DSH 会话时温和自动进入学习工作台一次，绝不干扰用户后续切回对话页（解决 P1-05）
      ctx.effect(() => {
        const AUTO_KEY = 'study-workbench:auto-opened'
        let stopped = false
        let timerId = null
        let userInteracted = false
        try {
          if (window.sessionStorage.getItem(AUTO_KEY)) return undefined
        } catch {
          return undefined
        }
        const onUserNav = () => {
          userInteracted = true
          try {
            window.sessionStorage.setItem(AUTO_KEY, '1')
          } catch {
            // ignore
          }
        }
        window.addEventListener('pointerdown', onUserNav, { capture: true, once: true })
        window.addEventListener('keydown', onUserNav, { capture: true, once: true })

        requestDockSummary()
          .then((summary) => {
            if (stopped || userInteracted || summary?.initialized !== true || summary?.openWorkbenchOnStart !== true) return
            const deadline = Date.now() + 3000
            const tryOpen = () => {
              if (stopped || userInteracted || Date.now() > deadline) return
              try {
                if (window.sessionStorage.getItem(AUTO_KEY)) return
              } catch {
                return
              }
              const target = findWorkbenchPanelButton()
              if (target) {
                try {
                  window.sessionStorage.setItem(AUTO_KEY, '1')
                } catch {
                  // 若无法持久化单次标记则安全放弃自动点击，避免重复拉回
                  return
                }
                target.click()
                return
              }
              timerId = setTimeout(tryOpen, 150)
            }
            timerId = setTimeout(tryOpen, 180)
          })
          .catch(() => {})
        return () => {
          stopped = true
          if (timerId) clearTimeout(timerId)
          window.removeEventListener('pointerdown', onUserNav, { capture: true })
          window.removeEventListener('keydown', onUserNav, { capture: true })
        }
      }, 'study-workbench: focus-home-auto-open')
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
