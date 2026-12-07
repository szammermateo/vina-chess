// ============================================================================
// Vina Chess Metagame & Core Engine App Root
// (With Safe Null Guild Profile Rendering and Reset Database Action)
// ============================================================================

import './style.css';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { getViteLoginPageUrl, signOutAndRedirect } from './login';
import { renderGuildHall } from './metagame/guilds';
import { renderSocialHub } from './metagame/social';
import { metagame } from './metagame/store';
import { renderMonetizationStore } from './metagame/store-monetization';
import { mountGuildLobby } from './metagame/guild-lobby';
import { MapRegion } from './metagame/types';
import { renderWorldMap } from './metagame/worldmap';
import { mountGame } from './ui/board';
import { music } from './ui/music';
import { mountLeaderboards } from './ui/leaderboards';

type AppTab = 'arena' | 'map' | 'tournament' | 'guild' | 'social' | 'store' | 'leaderboards';

/**
 * Checks whether the current URL carries an OAuth callback payload that
 * `@supabase/supabase-js` (`detectSessionInUrl: true`) is still exchanging.
 */
function hasPendingOAuthCallback(): boolean {
  const hash = window.location.hash;
  const search = window.location.search;
  return (
    hash.includes('access_token=') ||
    hash.includes('error=') ||
    search.includes('code=') ||
    search.includes('error=')
  );
}

/**
 * Resolves the active Supabase session, waiting briefly if an OAuth callback
 * token/code in the URL is still being finalized.
 */
async function resolveAuthenticatedSession(): Promise<Session | null> {
  if (!supabase || !isSupabaseConfigured) {
    return null;
  }

  const { data } = await supabase.auth.getSession();
  if (data.session) {
    return data.session;
  }

  if (!hasPendingOAuthCallback()) {
    return null;
  }

  return new Promise<Session | null>((resolve) => {
    let settled = false;
    const finish = (session: Session | null) => {
      if (settled) return;
      settled = true;
      subscription.unsubscribe();
      window.clearTimeout(timer);
      resolve(session);
    };

    const {
      data: { subscription },
    } = supabase!.auth.onAuthStateChange((_event, session) => {
      if (session) {
        finish(session);
      }
    });

    const timer = window.setTimeout(async () => {
      const latest = await supabase!.auth.getSession();
      finish(latest.data.session ?? null);
    }, 3500);
  });
}

function redirectToLoginPage(): void {
  const loginUrl = new URL(getViteLoginPageUrl());
  // Preserve any OAuth error parameters so login.html can display them
  const currentParams = new URLSearchParams(window.location.search);
  const errorDesc = currentParams.get('error_description') || currentParams.get('error');
  if (errorDesc) {
    loginUrl.searchParams.set('error_description', errorDesc);
  }
  window.location.replace(loginUrl.toString());
}

const DEFAULT_PLAYER_ICON = '♟️';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isImageUrl(value: string | undefined | null): value is string {
  return Boolean(value && /^(https?:\/\/|data:image\/)/i.test(value.trim()));
}

function initApp() {
  const root = document.getElementById('app')!;
  let currentTab: AppTab = 'arena';
  let activeRegionForMatch: MapRegion | undefined = undefined;
  let isSidebarOpen = false;
  let disposeArena: (() => void) | undefined;

  function renderNavbar() {
    const user = metagame.getUser();
    const guild = metagame.getGuild();

    const navEl = document.getElementById('main-nav-bar');
    if (!navEl) return;

    const rawAvatar = user.avatar?.trim() ?? '';
    const hasAvatarUrl = isImageUrl(rawAvatar);
    const fallbackIcon = !hasAvatarUrl && rawAvatar ? escapeHtml(rawAvatar) : DEFAULT_PLAYER_ICON;
    const safeUsername = escapeHtml(user.username || 'Player');
    const guildTagLabel = escapeHtml(guild ? `[${guild.tag}]` : '[Solo]');

    navEl.innerHTML = `
      <div class="nav-left-cluster">
        <button class="btn-codex-toggle ${isSidebarOpen ? 'active' : ''}" id="btn-toggle-codex" title="Toggle Realm Codex & Metagame Navigation">
          <span class="codex-icon">📜</span>
          <span class="codex-label">Realm Codex</span>
        </button>

        <div class="nav-brand-container">
          <div class="nav-brand-logo">⚔️</div>
          <div class="nav-brand-text">
            <span class="brand-title">VINA CHESS</span>
            <span class="brand-sub">CỜ NHÂN ĐỨC</span>
          </div>
        </div>
      </div>

      <div class="nav-center-status">
        <button class="top-quick-tab ${currentTab === 'arena' ? 'active' : ''}" id="btn-quick-arena">
          ♟️ Battlefield Arena
        </button>
        ${
          currentTab !== 'arena'
            ? `<span class="active-tab-indicator">
                &bull; Active Realm View: 
                <strong class="text-gold">
                  ${
                    currentTab === 'map'
                      ? '🌍 World Map'
                      : currentTab === 'tournament'
                        ? '🏆 Tournament Hub'
                        : currentTab === 'guild'
                          ? '🛡️ Guild Hall'
                          : currentTab === 'social'
                            ? '💬 War Council'
                            : currentTab === 'leaderboards' ? '🏆 Leaderboards' : '💎 Royal Treasury'
                  }
                </strong>
              </span>`
            : ''
        }
      </div>

      <div class="nav-user-profile">
        <button class="music-toggle ${music.isMuted() ? 'muted' : ''}" id="btn-music-toggle"
          ${music.isAvailable() ? '' : 'disabled'}
          title="${music.isAvailable() ? (music.isMuted() ? 'Play theme music' : 'Mute theme music') : 'Theme music file not found (public/audio/theme.m4a or theme.mp3)'}">
          ${music.isMuted() || !music.isAvailable() ? '🔇' : '🎵'}
        </button>
        <div class="user-chip" title="${safeUsername} ${guildTagLabel}">
          <span class="u-avatar">${
            hasAvatarUrl
              ? `<img class="u-avatar-img" src="${escapeHtml(rawAvatar)}" alt="${safeUsername}'s avatar" width="24" height="24" referrerpolicy="no-referrer" /><span class="u-avatar-fallback" aria-hidden="true" hidden>${DEFAULT_PLAYER_ICON}</span>`
              : `<span class="u-avatar-fallback" aria-hidden="true">${fallbackIcon}</span>`
          }</span>
          <div class="u-meta">
            <div class="u-name">
              <span class="u-name-text">${safeUsername}</span>
              <small class="u-guild-tag text-gold">${guildTagLabel}</small>
            </div>
            <div class="u-rank">${user.isGuildLeader ? 'King (Guild Leader)' : guild ? 'Squad Member' : 'Unaffiliated'}</div>
          </div>
        </div>
        <div class="wallet-chip" id="nav-wallet-chip" title="Click to open Royal Treasury & Coins">
          <span class="w-icon">💰</span>
          <span class="w-amount">${user.gameCoins.toFixed(0)} Coins</span>
        </div>
        <div class="vip-pill vip-${user.vipTier}">
          ${user.vipTier.toUpperCase()}
        </div>
        <button type="button" class="btn-nav-signout" id="btn-nav-signout" title="Sign out of Vina Chess">
          Sign Out
        </button>
      </div>
    `;

    const avatarImg = navEl.querySelector<HTMLImageElement>('.u-avatar-img');
    avatarImg?.addEventListener('error', () => {
      avatarImg.remove();
      const fallbackEl = navEl.querySelector<HTMLElement>('.u-avatar-fallback');
      if (fallbackEl) fallbackEl.hidden = false;
    });

    navEl.querySelector('#btn-toggle-codex')?.addEventListener('click', () => {
      toggleSidebar();
    });

    navEl.querySelector('#btn-quick-arena')?.addEventListener('click', () => {
      switchTab('arena');
    });

    navEl.querySelector('#nav-wallet-chip')?.addEventListener('click', () => {
      switchTab('store');
    });

    navEl.querySelector('#btn-music-toggle')?.addEventListener('click', () => {
      music.toggle();
    });

    navEl.querySelector('#btn-nav-signout')?.addEventListener('click', () => {
      void signOutAndRedirect();
    });
  }

  function renderSidebar() {
    const sidebarEl = document.getElementById('realm-codex-sidebar');
    if (!sidebarEl) return;

    const user = metagame.getUser();
    const guild = metagame.getGuild();
    const tournament = metagame.getTournament();

    sidebarEl.innerHTML = `
      <div class="codex-sidebar-inner">
        <div class="codex-header">
          <div class="codex-title-wrap">
            <span class="codex-crest">📜</span>
            <div>
              <h3>REALM CODEX</h3>
              <small>War Conquest Navigation</small>
            </div>
          </div>
          <button class="btn-close-codex" id="btn-close-codex" title="Close Codex">✕</button>
        </div>

        <nav class="codex-nav-list">
          <button class="codex-nav-item ${currentTab === 'leaderboards' ? 'active' : ''}" data-tab="leaderboards">
            <span class="cni-icon">🏆</span><div class="cni-content"><strong>Leaderboards</strong><small>Personal & Clan Elo</small></div>
          </button>
          <button class="codex-nav-item ${currentTab === 'arena' ? 'active' : ''}" data-tab="arena">
            <span class="cni-icon">♟️</span>
            <div class="cni-content">
              <strong>Chess Arena</strong>
              <small>Active Battlefield</small>
            </div>
          </button>

          <button class="codex-nav-item ${currentTab === 'map' ? 'active' : ''}" data-tab="map">
            <span class="cni-icon">🌍</span>
            <div class="cni-content">
              <strong>World Map</strong>
              <small>32 Strategic Territories</small>
            </div>
            <span class="cni-badge">32</span>
          </button>

          <button class="codex-nav-item ${currentTab === 'tournament' ? 'active' : ''}" data-tab="tournament">
            <span class="cni-icon">🏆</span>
            <div class="cni-content">
              <strong>Tournament Hub</strong>
              <small>Biweekly guild conquest</small>
            </div>
            <span class="cni-badge gold-badge">32 maps</span>
          </button>

          <button class="codex-nav-item ${currentTab === 'guild' ? 'active' : ''}" data-tab="guild">
            <span class="cni-icon">🛡️</span>
            <div class="cni-content">
              <strong>Guild Hall</strong>
              <small>${guild ? `[${guild.tag}] ${guild.name}` : 'Enlist or Form Guild'}</small>
            </div>
          </button>

          <button class="codex-nav-item ${currentTab === 'social' ? 'active' : ''}" data-tab="social">
            <span class="cni-icon">💬</span>
            <div class="cni-content">
              <strong>War Council & Chat</strong>
              <small>Global Lobbies & Spectator</small>
            </div>
          </button>

          <button class="codex-nav-item ${currentTab === 'store' ? 'active' : ''}" data-tab="store">
            <span class="cni-icon">💎</span>
            <div class="cni-content">
              <strong>Royal Treasury & Armory</strong>
              <small>VIP Plans & Tactical Artifacts</small>
            </div>
          </button>
        </nav>

        <div class="codex-footer">
          <div class="codex-footer-status">
            <span>Guild tournament</span>
            <strong class="text-gold">Biweekly</strong>
          </div>
          <div class="codex-footer-status">
            <span>Commander Status:</span>
            <strong>${user.username} &bull; ${user.vipTier.toUpperCase()}</strong>
          </div>
        </div>
      </div>
    `;

    sidebarEl.querySelector('#btn-close-codex')?.addEventListener('click', () => {
      toggleSidebar(false);
    });

    sidebarEl.querySelectorAll('.codex-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab') as AppTab;
        switchTab(tab);
        toggleSidebar(false);
      });
    });
  }

  function toggleSidebar(forceState?: boolean) {
    isSidebarOpen = forceState !== undefined ? forceState : !isSidebarOpen;
    const sidebarEl = document.getElementById('realm-codex-sidebar');
    const backdropEl = document.getElementById('sidebar-backdrop');
    if (sidebarEl) {
      if (isSidebarOpen) {
        sidebarEl.classList.add('open');
      } else {
        sidebarEl.classList.remove('open');
      }
    }
    if (backdropEl) {
      if (isSidebarOpen) {
        backdropEl.classList.add('active');
      } else {
        backdropEl.classList.remove('active');
      }
    }
    renderNavbar();
  }

  function switchTab(tab: AppTab) {
    disposeArena?.();
    disposeArena = undefined;
    currentTab = tab;
    renderNavbar();
    renderSidebar();
    const contentEl = document.getElementById('tab-content-container')!;
    contentEl.replaceChildren();

    switch (tab) {
      case 'leaderboards':
        disposeArena = mountLeaderboards(contentEl);
        break;
      case 'arena':
        disposeArena = mountGame(contentEl, activeRegionForMatch);
        break;
      case 'map':
        renderWorldMap(contentEl, (selectedRegion) => {
          activeRegionForMatch = selectedRegion;
          switchTab('arena');
        });
        break;
      case 'tournament':
        disposeArena = mountGuildLobby(contentEl);
        break;
      case 'guild':
        renderGuildHall(contentEl);
        break;
      case 'social':
        renderSocialHub(contentEl);
        break;
      case 'store':
        renderMonetizationStore(contentEl);
        break;
    }
  }

  // App root shell
  root.innerHTML = `
    <div class="app-root-shell">
      <header class="main-nav-bar" id="main-nav-bar"></header>
      <div class="app-body-layout">
        <!-- Collapsible Metagame Realm Codex Sidebar -->
        <aside class="realm-codex-sidebar" id="realm-codex-sidebar"></aside>
        <div class="sidebar-backdrop" id="sidebar-backdrop"></div>
        <main class="tab-content-container" id="tab-content-container"></main>
      </div>
    </div>
  `;

  document.getElementById('sidebar-backdrop')?.addEventListener('click', () => {
    toggleSidebar(false);
  });

  root.addEventListener('open-guild-tournament', () => switchTab('tournament'));
  renderNavbar();
  renderSidebar();
  switchTab('arena');

  metagame.subscribe(() => {
    renderNavbar();
    renderSidebar();
  });

  music.subscribe(renderNavbar);
  music.init();
}

async function bootGatedApp(): Promise<void> {
  const root = document.getElementById('app');
  if (root) {
    // Render neutral loading gate; main board is never mounted until auth succeeds
    root.innerHTML = `
      <div class="auth-gate-loader" role="status" aria-live="polite">
        <div class="auth-crest" aria-hidden="true">⚔️</div>
        <p class="auth-eyebrow">VERIFYING COMMANDER SEAL…</p>
      </div>
    `;
  }

  const session = await resolveAuthenticatedSession();
  if (!session) {
    redirectToLoginPage();
    return;
  }

  // Strip OAuth tokens/codes from the address bar once authenticated
  if (hasPendingOAuthCallback()) {
    const cleanUrl = window.location.origin + window.location.pathname;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  // Continuously enforce the strict gate if the session expires or is signed out
  supabase?.auth.onAuthStateChange((event, nextSession) => {
    if (event === 'SIGNED_OUT' || !nextSession) {
      redirectToLoginPage();
    }
  });

  await metagame.hydrateFromSupabase();
  initApp();
}

void bootGatedApp();
