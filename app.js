
        // ── Welcome-screen buttons ───────────────────────────────────────────
        // Lives on as its own file so in-app WebViews (Telegram, Facebook,
        // Android WebView) that erase or skip large inline script blocks still
        // fetch and run this one. Wiring by id with a real listener means the
        // two buttons below cannot depend on script-generated markup chains.
        function setupWelcomeIntroChime() {
            const welcome = document.getElementById('view-welcome');
            if (!welcome) return;

            let played = false;
            let playbackStarted = false;
            let resumePending = false;
            let audioContext = null;
            let listenersBound = false;
            const storageKey = 'oddzone_intro_played_v2';

            function hasPlayed() {
                if (played) return true;
                try {
                    played = sessionStorage.getItem(storageKey) === '1';
                } catch (error) {
                    console.warn('[OddZone] Could not read the intro playback session flag:', error);
                }
                return played;
            }

            function markPlayed() {
                played = true;
                try {
                    sessionStorage.setItem(storageKey, '1');
                } catch (error) {
                    console.warn('[OddZone] Could not save the intro playback session flag:', error);
                }
            }

            function isMuted() {
                try {
                    return localStorage.getItem('oddzone-game-sound') === 'off';
                } catch (error) {
                    console.warn('[OddZone] Could not read the sound preference:', error);
                    return false;
                }
            }

            function welcomeIsVisible() {
                return !welcome.classList.contains('hidden') && welcome.getClientRects().length > 0;
            }

            function removeUnlockListeners() {
                if (!listenersBound) return;
                welcome.removeEventListener('pointerdown', unlockAndPlay);
                welcome.removeEventListener('touchstart', unlockAndPlay);
                welcome.removeEventListener('keydown', unlockAndPlay);
                listenersBound = false;
            }

            function playJingle(context) {
                if (playbackStarted || hasPlayed() || isMuted() || !welcomeIsVisible()) return;
                playbackStarted = true;
                removeUnlockListeners();
                markPlayed();

                const start = context.currentTime;
                const master = context.createGain();
                master.gain.setValueAtTime(0.0001, start);
                master.gain.exponentialRampToValueAtTime(0.2, start + 0.025);
                master.gain.exponentialRampToValueAtTime(0.0001, start + 1.8);
                master.connect(context.destination);

                [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
                    const noteStart = start + index * 0.16;
                    const noteEnd = start + 1.76;
                    const oscillator = context.createOscillator();
                    const envelope = context.createGain();
                    oscillator.type = 'triangle';
                    oscillator.frequency.setValueAtTime(frequency, noteStart);
                    envelope.gain.setValueAtTime(0.0001, noteStart);
                    envelope.gain.exponentialRampToValueAtTime(0.42, noteStart + 0.025);
                    envelope.gain.setValueAtTime(0.42, noteEnd - 0.12);
                    envelope.gain.exponentialRampToValueAtTime(0.0001, noteEnd);
                    oscillator.connect(envelope);
                    envelope.connect(master);
                    oscillator.start(noteStart);
                    oscillator.stop(noteEnd + 0.01);
                });
            }

            function resumeAndPlay(fromUserGesture = false) {
                if (playbackStarted || hasPlayed() || isMuted() || !welcomeIsVisible()) return;
                const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
                if (!AudioContextConstructor) return;

                try {
                    if (!audioContext) audioContext = new AudioContextConstructor();
                    if (audioContext.state === 'running') {
                        playJingle(audioContext);
                        return;
                    }
                    if ((resumePending && !fromUserGesture) || typeof audioContext.resume !== 'function') return;
                    resumePending = true;
                    audioContext.resume().then(() => {
                        resumePending = false;
                        if (audioContext.state === 'running') playJingle(audioContext);
                    }).catch(() => {
                        resumePending = false;
                    });
                } catch (error) {
                    resumePending = false;
                    console.warn('[OddZone] Could not start the intro chime:', error);
                }
            }

            function unlockAndPlay() {
                resumeAndPlay(true);
            }

            if (hasPlayed() || isMuted()) return;
            welcome.addEventListener('pointerdown', unlockAndPlay);
            welcome.addEventListener('touchstart', unlockAndPlay, { passive: true });
            welcome.addEventListener('keydown', unlockAndPlay);
            listenersBound = true;
            resumeAndPlay();
        }

        function wireWelcomeAuthButtons() {
            const buttons = [
                [document.getElementById('btn-start-playing'), 'signup'],
                [document.getElementById('btn-login-link'), 'login'],
            ];
            buttons.forEach(function (entry) {
                const button = entry[0];
                if (!button || button.dataset.authWired === '1') return;
                button.dataset.authWired = '1';
                button.addEventListener('click', function (event) {
                    event.preventDefault();
                    openWelcomeAuth(button.dataset.authMode || entry[1]);
                });
            });
        }

        // This file never executes before its own body is usable; the guard keeps
        // an unexpected host that loads it early from reading a missing element.
        setupWelcomeIntroChime();
        window.__wireWelcomeAuthButtons = wireWelcomeAuthButtons;
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', wireWelcomeAuthButtons);
        } else {
            wireWelcomeAuthButtons();
        }

        // Signals "the app script is executing" before anything heavy below can
        // throw. The companion check in index.html uses this to tell a blocked
        // app.js apart from a late runtime error.
        document.documentElement.dataset.oddzoneReady = '1';

        // Repo-relative asset resolver. This file is now the single owner of
        // `assetUrl`; <head> only publishes window.ODDZONE_ASSET_PREFIX.
        //
        // The binding is deliberately wrapped in a closure: a top-level
        // `const assetUrl` in a classic external script is a real global lexical
        // binding, so declaring the same name in another script element is a
        // parse-time SyntaxError that kills this ENTIRE file (that is what left
        // START PLAYING / Log in dead). One name, one owner, exposed only
        // through window.
        //
        // NOTE: never write a literal closing script tag anywhere in this file,
        // not even inside a comment or a template string -- in the HTML it
        // silently truncated the whole block and every handler below it.
        const assetUrl = (function () {
            if (typeof window.assetUrl === 'function') return window.assetUrl;
            return function assetUrl(pathOrUrl) {
                const raw = String(pathOrUrl || '').trim();
                if (!raw) return '';
                if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
                if (raw.startsWith('./') || raw.startsWith('../')) return raw;
                return (window.ODDZONE_ASSET_PREFIX || './') + raw.replace(/^\/+/, '');
            };
        })();
        window.assetUrl = assetUrl;

        const oddzoneServiceWorkerRegistrationPromise = (() => {
            if (!('serviceWorker' in navigator)) return Promise.resolve(null);
            const scriptUrl = document.currentScript?.src || new URL('./app.js', location.href).href;
            const appRoot = new URL('./', scriptUrl);
            return navigator.serviceWorker.register(new URL('sw.js', appRoot).href, {
                scope: appRoot.pathname
            }).catch(error => {
                console.warn('[OddZone] Service worker registration failed:', error);
                return null;
            });
        })();

        // Static <img> cards keep a readable repo-relative path in the markup
        // and are re-pointed at the deploy-safe URL the moment this script
        // runs, so the browser never keeps a request for a path that is
        // guaranteed to 404 (which paints the broken-image placeholder).
        // Moved here from <head>: with a sub-path deploy the prefix derived
        // from THIS file's location is the correct one.
        function applyStaticAssetSources() {
            document.querySelectorAll('img[data-asset-src]').forEach(function (img) {
                const resolved = assetUrl(img.getAttribute('data-asset-src'));
                if (resolved && resolved !== img.getAttribute('src')) img.setAttribute('src', resolved);
            });
        }
        applyStaticAssetSources();
        document.addEventListener('DOMContentLoaded', applyStaticAssetSources);
        window.applyStaticAssetSources = applyStaticAssetSources;

        let currentAuthMode = 'login';
        let userWalletBalance = 0;
        let userWalletCashBalance = 0;
        let userWalletBonusBalance = 0;
        let userBonusWagerProgress = 0;
        let userBonusWagerTarget = 0;
        let selectedDepositTier = 'standard';
        let activeUser = { name: "Player_One", email: "player@oddzone.ng" };
        let supabaseAuthClient = null;
        let selectedGameId = '';
        let selectedGameTitle = '';
        let selectedGameUrl = '';
        let activeGameFilter = 'all';
        let gameLaunchToken = 0;
        let activeTimedMatch = null;
        let pendingTimedMatchMode = null;
        let matchTimerInterval = null;
        let matchFinishFallback = null;
        let activeGameScore = 0;
        // Highest score banked so far in the current run. Survives the game
        // restarting itself after a death, so the total never goes backwards.
        let bankedGameScore = 0;
        let gameRestartTimer = null;
        let gameOverBannerTimer = null;
        let selectedStakeAmount = 1000;
        let activeStakeChallenge = null; // { id, gameId, stake, payout, status }
        let stakeOpenInProgress = false;
        let stakeScoreRetryInProgress = false;
        const settledDuelResultsShown = new Set();
        const settledDuelResultsInProgress = new Set();
        let serverPracticeXp = null;
        let serverPracticeXpClaimedOn = null;
        let serverPracticeScores = null;
        let practiceDataLoadInProgress = false;
        const practiceLeaderboardCache = new Map();
        const practiceLeaderboardRequests = new Set();
        const RAKE_PERCENT = 10;
        const MATCH_DURATION_MS = 120000; // 2 minutes per match
        // 8-Ball Pool is played in strict 1-minute runs: each player gets ONE
        // minute, counted from their first shot (never from page load or while
        // they are waiting for a rival). Every other game keeps 2 minutes.
        const POOL_RUN_DURATION_MS = 60000;
        const STORAGE_KEYS = {
            walletBalance: 'oddzone-wallet-balance',
            withdrawals: 'oddzone-withdrawals',
            transactions: 'oddzone-transactions',
            users: 'oddzone-users',
            currentUser: 'oddzone-current-user'
        };
        function profilePhotoStorageKey(user = activeUser) {
            const identity = user?.id || (user?.email || 'guest').toLowerCase();
            return `oddzone-profile-photo:${identity}`;
        }

        function getProfilePhoto(user = activeUser) {
            if (user?.photo) return user.photo;
            const key = profilePhotoStorageKey(user);
            try {
                return localStorage.getItem(key) || sessionStorage.getItem(key) || null;
            } catch (error) {
                console.warn('Could not read the saved profile photo:', error);
                return null;
            }
        }

        const GAME_CATALOG = [
            // 8-Ball Pool is the flagship: it is first in the catalog, the
            // featured card on the home screen and the first Popular tile.
            // It is the only module with a live duel + async stake mode.
            { id: '8ball', title: '8-Ball Pool', category: 'Pool arcade', group: 'arcade', icon: 'fa-circle-notch', tone: 'text-emerald-200', art: 'bg-emerald-950', preview: 'games/previews/8-ball-pool.svg', path: 'games/standalone/8-ball-pool.html' },
            { id: 'pipe-hopper', title: 'Pipe Hopper', category: 'Tap arcade', group: 'arcade', icon: 'fa-feather-pointed', tone: 'text-emerald-300', art: 'bg-teal-950', preview: 'games/previews/pipe-hopper.svg', path: 'games/standalone/pipe-hopper.html' },
            { id: 'breakout', title: 'Breakout', category: 'Brick breaker', group: 'arcade', icon: 'fa-table-cells', tone: 'text-orange-300', art: 'bg-orange-950', preview: 'games/previews/breakout.svg', path: 'games/standalone/breakout.html' },
            { id: 'cave-runner', title: 'Cave Runner 3D', category: 'Three.js runner', group: '3d', icon: 'fa-person-running', tone: 'text-orange-200', art: 'bg-stone-900', preview: 'games/previews/cave-runner.svg', path: 'games/cave-runner/dist/index.html' },
            { id: 'memory-match', title: 'Memory Match', category: 'Card memory', group: 'puzzle', icon: 'fa-clone', tone: 'text-pink-300', art: 'bg-rose-950', preview: 'games/previews/memory-match.svg', path: 'games/standalone/memory-match.html' },
            { id: 'hextris', title: 'Hextris', category: 'Puzzle hex', group: 'puzzle', icon: 'fa-cubes', tone: 'text-fuchsia-300', art: 'bg-purple-950', preview: 'games/previews/hextris.svg', path: 'games/hextris/index.html' },
            { id: 'piano-tiles', title: 'Piano Tiles', category: 'Music rhythm', group: 'arcade', icon: 'fa-music', tone: 'text-white', art: 'bg-neutral-900', preview: 'games/previews/piano-tiles.svg', path: 'games/standalone/piano-tiles.html' },
            { id: 'rail-runner-3d', title: 'Rail Runner 3D', category: '3D endless runner', group: '3d', icon: 'fa-person-running', tone: 'text-amber-200', art: 'bg-[#1b1f3a]', preview: 'games/previews/rail-runner-3d.svg', path: 'games/standalone/rail-runner-3d.html' },
            { id: 'block-blast', title: 'Block Blast', category: 'Block puzzle', group: 'puzzle', icon: 'fa-cubes', tone: 'text-blue-300', art: 'bg-blue-900', preview: 'games/previews/block-blast.svg', path: 'games/standalone/block_blast/index.html' }
        ];

        // ── Cross-module bridge ──────────────────────────────────────────────
        // matchmaking.js is an ES module, so it cannot see the `let` bindings
        // above (they are script-scoped, not properties of window). Every
        // guard in that file tested `window.activeUser` / `window.userWallet-
        // Balance`, which were permanently undefined -- so the guest check and
        // the balance check silently never ran and "Accept Duel" did nothing.
        // These getters stay live as the values are reassigned.
        Object.defineProperty(window, 'activeUser', {
            get: () => activeUser,
            configurable: true
        });
        Object.defineProperty(window, 'userWalletBalance', {
            get: () => userWalletBalance,
            configurable: true
        });

        // matchmaking.js also calls refreshWalletFromServer() and
        // renderActiveChallenges() from its realtime handler. Those are
        // hoisted function DECLARATIONS, so the calls resolve on their own
        // within this script -- the only thing needed is a reference tha
        // the module can see, so plain assignment is enough.
        //
        // Do NOT use a lazy eval-based getter here. An earlier version did,
        // and it broke the entire page: the getter body referenced bindings
        // declared further down the file, and the resulting throw aborted
        // top-level execution, so every `const` after this point (including
        // GAME_PLAYER_BASES) silently never initialised.
        //
        // The forwarder must call the captured binding, NOT the bare name.
        // `(...args) => refreshWalletFromServer(...args)` recurses forever:
        // the identifier resolves through the window property that this very
        // line defines, so the arrow calls itself until the stack overflows
        // ("Maximum call stack size exceeded" in refreshWalletFromServer).
        // Capturing the declaration in a const first pins the real function
        // before the global is shadowed, so the call can no longer loop.
        // matchmaking.js delegates its realtime work to the duel channel
        // defined further down, which owns the whole
        // QUEUED -> MATCHED -> PLAYING -> WON/LOST/TIE flow. Plain assignmen
        // for the same reason as the two forwarders below.
        window.subscribeDuelRealtime = subscribeDuelRealtime;
        window.acceptStakeChallenge = acceptStakeChallenge;

        const __refreshWalletFromServer = refreshWalletFromServer;
        const __renderActiveChallenges = renderActiveChallenges;
        window.refreshWalletFromServer = (...args) => __refreshWalletFromServer(...args);
        window.renderActiveChallenges = (...args) => __renderActiveChallenges(...args);

        function setGameFilter(group) {
            activeGameFilter = group;
            document.querySelectorAll('.game-filter-chip').forEach(chip => {
                const isActive = chip.dataset.filter === group;
                chip.classList.toggle('active', isActive);
                chip.classList.toggle('font-bold', isActive);
                chip.classList.toggle('text-slate-300', !isActive);
            });
            renderGameCards();
        }

        function visibleGames() {
            const query = (document.getElementById('game-search')?.value || '').trim().toLowerCase();
            return GAME_CATALOG.filter(game => {
                const matchesGroup = activeGameFilter === 'all' || game.group === activeGameFilter;
                const matchesQuery = !query || `${game.title} ${game.category}`.toLowerCase().includes(query);
                return matchesGroup && matchesQuery;
            });
        }

        const GAME_PLAYER_BASES = {
            'pipe-hopper': 1890,
            'breakout': 1420,
            'cave-runner': 1670,
            'memory-match': 980,
            'hextris': 2780,
            'piano-tiles': 2310,
            'rail-runner-3d': 1820,
            '8ball': 2540
        };

        function getGamePlayerCount(gameId) {
            const base = GAME_PLAYER_BASES[gameId] || 1200;
            const minuteSeed = Math.floor(Date.now() / 60000) % 60;
            const variance = Math.sin((gameId || '').length * 7 + minuteSeed) * 95 + ((minuteSeed * 13) % 47);
            return Math.max(320, Math.floor(base + variance));
        }

        function renderGameCards() {
            const grid = document.getElementById('games-grid');
            const count = document.getElementById('lobby-game-count');
            const games = visibleGames();
            if (count) count.textContent = String(games.length);
            renderHomePopularGames();
            if (!grid) return;
            grid.replaceChildren();
            if (!games.length) {
                const empty = document.createElement('p');
                empty.className = 'col-span-2 rounded-xl border border-white/10 bg-cardBg px-4 py-6 text-center text-xs text-slate-400';
                empty.textContent = 'No games match that search.';
                grid.appendChild(empty);
                return;
            }
            games.forEach(game => {
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'app-row group flex items-center gap-3 p-3 text-left transition hover:border-cyan-300/50';
                card.addEventListener('click', () => openGameOptions(game.id));

                const art = document.createElement('img');
                art.className = 'h-16 w-24 shrink-0 rounded-xl object-cover';
                art.src = assetUrl(game.preview);
                art.alt = `${game.title} game preview`;
                art.loading = 'lazy';

                const details = document.createElement('div');
                details.className = 'min-w-0 flex-1';
                const title = document.createElement('p');
                title.className = 'truncate text-sm font-bold';
                title.textContent = game.title;
                const action = document.createElement('div');
                action.className = 'mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-400';

                const meta = document.createElement('div');
                meta.className = 'flex items-center gap-2';
                const type = document.createElement('span');
                type.textContent = game.category;
                const liveCount = document.createElement('span');
                liveCount.className = 'flex items-center gap-1 font-semibold text-emerald-400';
                liveCount.innerHTML = `<span class="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>${getGamePlayerCount(game.id).toLocaleString()} playing`;
                meta.append(type, liveCount);

                const play = document.createElement('span');
                play.className = 'shrink-0 font-semibold text-cyan-200';
                play.innerHTML = 'Play <i class="fa-solid fa-arrow-right ml-1" aria-hidden="true"></i>';
                action.append(meta, play);
                details.append(title, action);
                card.append(art, details);
                grid.appendChild(card);
            });
        }

        function renderHomePopularGames() {
            const grid = document.getElementById('home-popular-games');
            if (!grid) return;
            grid.replaceChildren();
            // The featured Pool card sits above the four-game popular preview.
            const popularGameIds = ['cave-runner', 'pipe-hopper', 'block-blast', 'piano-tiles'];
            const popularList = popularGameIds.map(id => GAME_CATALOG.find(g => g.id === id)).filter(Boolean);
            popularList.forEach(game => {
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'app-panel min-w-0 p-3 text-left transition hover:border-fuchsia-300/50';
                card.addEventListener('click', () => openGameOptions(game.id));
                const preview = document.createElement('img');
                preview.className = 'mb-3 block aspect-[16/9] w-full rounded-xl object-cover';
                preview.src = assetUrl(game.preview);
                preview.alt = `${game.title} game preview`;
                preview.loading = 'lazy';
                const title = document.createElement('span');
                title.className = 'block truncate text-xs font-bold';
                title.textContent = game.title;
                const type = document.createElement('span');
                type.className = 'mt-1 block truncate text-[10px] text-slate-400';
                type.textContent = game.category;
                const liveCount = document.createElement('span');
                liveCount.className = 'mt-1 flex items-center gap-1 text-[9px] font-semibold text-emerald-400';
                liveCount.innerHTML = `<span class="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>${getGamePlayerCount(game.id).toLocaleString()} playing`;
                const action = document.createElement('span');
                action.className = 'mt-2 block text-[10px] font-bold text-fuchsia-300';
                action.textContent = 'Play trial →';
                card.append(preview, title, type, liveCount, action);
                grid.appendChild(card);
            });
        }

        function readLocalPracticeScores() {
            try {
                const storedScores = JSON.parse(localStorage.getItem('oddzone-practice-scores') || '[]');
                return Array.isArray(storedScores) ? storedScores : [];
            } catch (error) {
                return [];
            }
        }

        function saveLocalPracticeScores(scores) {
            localStorage.setItem('oddzone-practice-scores', JSON.stringify(scores.slice(0, 50)));
        }

        function markLocalPracticeScoreSynced(clientRunId, synced = true) {
            const scores = readLocalPracticeScores();
            const score = scores.find(item => item.clientRunId === clientRunId);
            if (!score) return;
            score.practiceSynced = synced !== false;
            saveLocalPracticeScores(scores);
        }

        function readPracticeScores() {
            if (activeUser.id && !activeUser.isGuest && Array.isArray(serverPracticeScores)) {
                return serverPracticeScores;
            }
            return readLocalPracticeScores();
        }

        function practiceScoreFromServer(row) {
            return {
                id: row.id,
                clientRunId: row.client_run_id,
                game: GAME_CATALOG.find(game => game.id === row.game_id)?.title || 'Arcade Game',
                gameId: row.game_id,
                mode: 'practice',
                playerName: activeUser.name || 'Player',
                playerEmail: activeUser.email || '',
                score: Number(row.score),
                durationSeconds: Number(row.duration_seconds),
                completedAt: row.created_at,
                practiceSynced: true
            };
        }

        function setPracticeSyncStatus(message, isError = false) {
            const status = document.getElementById('practice-sync-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-emerald-300', !isError && Boolean(message));
        }

        async function loadPracticeAccountData() {
            if (practiceDataLoadInProgress || !activeUser.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) {
                setPracticeSyncStatus('Could not connect to sync practice progress.', true);
                return;
            }

            const userId = activeUser.id;
            const userEmail = (activeUser.email || '').toLowerCase();
            practiceDataLoadInProgress = true;
            setPracticeSyncStatus('Syncing practice progress…');
            try {
                const { data: profile, error: profileError } = await client
                    .from('profiles')
                    .select('practice_xp, practice_xp_claimed_on')
                    .eq('id', userId)
                    .maybeSingle();
                if (profileError) throw profileError;
                if (activeUser.id !== userId) return;
                if (!profile) throw new Error('No profile found for practice progress.');

                serverPracticeXp = Number(profile.practice_xp) || 0;
                serverPracticeXpClaimedOn = profile.practice_xp_claimed_on || null;
                updatePracticeRewardDisplay();

                const localScores = readLocalPracticeScores();
                const ownedScores = localScores.filter(score =>
                    (score.playerEmail || '').toLowerCase() === userEmail
                );
                let localScoresChanged = false;
                for (const score of ownedScores) {
                    if (!score.clientRunId) {
                        score.clientRunId = createStakeRequestId();
                        localScoresChanged = true;
                    }
                    if (typeof score.practiceSynced !== 'boolean') {
                        score.practiceSynced = false;
                        localScoresChanged = true;
                    }
                }
                if (localScoresChanged) saveLocalPracticeScores(localScores);

                for (const score of ownedScores) {
                    if (activeUser.id !== userId) return;
                    if (score.practiceSynced) continue;
                    if (!GAME_CATALOG.some(game => game.id === score.gameId)
                        || !Number.isSafeInteger(Number(score.score))
                        || Number(score.score) < 0) {
                        score.practiceSynced = true;
                        markLocalPracticeScoreSynced(score.clientRunId);
                        continue;
                    }
                    const { error } = await client.rpc('record_practice_score', {
                        p_client_run_id: score.clientRunId,
                        p_game_id: score.gameId,
                        p_score: Number(score.score),
                        p_duration_seconds: Math.min(120, Math.max(1, Number(score.durationSeconds) || 120))
                    });
                    if (activeUser.id !== userId) return;
                    if (error) {
                        console.warn('Could not sync a saved practice score:', error);
                        setPracticeSyncStatus('Some saved scores could not sync. They will retry next time you sign in.', true);
                        continue;
                    }
                    score.practiceSynced = true;
                    markLocalPracticeScoreSynced(score.clientRunId);
                }

                const { data: rows, error: scoresError } = await client
                    .from('practice_scores')
                    .select('id, client_run_id, game_id, score, duration_seconds, created_at')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(50);
                if (scoresError) throw scoresError;
                if (activeUser.id !== userId) return;
                serverPracticeScores = (rows || []).map(practiceScoreFromServer);
                practiceLeaderboardCache.clear();
                renderDashboardScores();
                renderProfileStats();
                const hasPendingLocalScores = ownedScores.some(score => !score.practiceSynced);
                if (!hasPendingLocalScores) setPracticeSyncStatus('Practice progress synced to your account.');
                renderLocalScoreLeaderboard();
            } catch (error) {
                console.warn('Could not sync practice progress:', error);
                setPracticeSyncStatus(error?.message || 'Could not sync practice progress.', true);
            } finally {
                practiceDataLoadInProgress = false;
            }
        }

        async function refreshPracticeXpFromServer() {
            if (!activeUser.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not connect to refresh practice XP.');

            const userId = activeUser.id;
            const { data: profile, error } = await client
                .from('profiles')
                .select('practice_xp')
                .eq('id', userId)
                .maybeSingle();
            if (error) throw error;
            if (activeUser.id !== userId) return;
            if (!profile) throw new Error('No profile found to refresh practice XP.');

            serverPracticeXp = Number(profile.practice_xp) || 0;
            updatePracticeRewardDisplay();
        }

        function practiceStorageKey(suffix) {
            return `oddzone-${suffix}:${(activeUser.email || 'guest').toLowerCase()}`;
        }

        function getPracticeXp() {
            if (activeUser.id && !activeUser.isGuest) return Number(serverPracticeXp) || 0;
            return Number(localStorage.getItem(practiceStorageKey('practice-xp'))) || 0;
        }

        function updatePracticeDashboard() {
            const today = new Date().toDateString();
            const todaysScores = readPracticeScores().filter(result =>
                (!result.playerEmail || result.playerEmail.toLowerCase() === activeUser.email.toLowerCase()) &&
                new Date(result.completedAt).toDateString() === today
            ).length;
            const count = document.getElementById('daily-quest-count');
            const progress = document.getElementById('daily-quest-progress');
            if (count) count.textContent = `${Math.min(todaysScores, 3)}/3`;
            if (progress) progress.style.width = `${Math.min(todaysScores / 3, 1) * 100}%`;
            updatePracticeRewardDisplay();
        }

        function updatePracticeRewardDisplay() {
            const xp = getPracticeXp();
            ['practice-xp-balance', 'wallet-practice-xp'].forEach(id => {
                const node = document.getElementById(id);
                if (node) node.textContent = `${xp.toLocaleString()} XP`;
            });
            const isCloudAccount = Boolean(activeUser.id && !activeUser.isGuest);
            const claimedToday = isCloudAccount
                ? serverPracticeXpClaimedOn === new Date().toISOString().slice(0, 10)
                : localStorage.getItem(practiceStorageKey('daily-claim-date')) === new Date().toDateString();
            ['home-daily-claim', 'rewards-daily-claim'].forEach(id => {
                const button = document.getElementById(id);
                if (!button) return;
                button.textContent = claimedToday ? 'Claimed today' : 'Claim reward';
                button.disabled = claimedToday;
                button.classList.toggle('opacity-50', claimedToday);
                button.classList.toggle('cursor-not-allowed', claimedToday);
            });
        }

        async function claimDailyReward() {
            if (activeUser.id && !activeUser.isGuest) {
                const client = getSupabaseAuthClient();
                if (!client) {
                    setPracticeSyncStatus('Reconnect before claiming your daily XP.', true);
                    return;
                }
                const buttons = ['home-daily-claim', 'rewards-daily-claim']
                    .map(id => document.getElementById(id))
                    .filter(Boolean);
                buttons.forEach(button => { button.disabled = true; });
                try {
                    const { data, error } = await client.rpc('claim_daily_practice_xp');
                    if (error) throw error;
                    if (!data || !Number.isFinite(Number(data.practice_xp))) {
                        throw new Error('The server did not confirm the practice XP balance.');
                    }
                    serverPracticeXp = Number(data.practice_xp);
                    serverPracticeXpClaimedOn = data.claimed_on || null;
                    updatePracticeRewardDisplay();
                    setPracticeSyncStatus(data.claimed
                        ? 'Daily reward claimed: 50 practice XP.'
                        : 'You already claimed today’s practice XP.');
                } catch (error) {
                    console.warn('Could not claim daily practice XP:', error);
                    setPracticeSyncStatus(error?.message || 'Could not claim daily practice XP.', true);
                    updatePracticeRewardDisplay();
                    alert(error?.message || 'Could not claim daily practice XP. Please try again.');
                }
                return;
            }

            const key = practiceStorageKey('daily-claim-date');
            const today = new Date().toDateString();
            if (localStorage.getItem(key) === today) return;
            localStorage.setItem(key, today);
            localStorage.setItem(practiceStorageKey('practice-xp'), String(getPracticeXp() + 50));
            updatePracticeRewardDisplay();
        }

        async function inviteFriend() {
            const inviteUrl = new URL(window.location.href);
            inviteUrl.searchParams.set('invite', activeUser.name || 'player');
            const shareData = { title: 'Join me on OddZone', text: 'Try a skill game with me on OddZone.', url: inviteUrl.toString() };
            try {
                if (navigator.share) {
                    await navigator.share(shareData);
                    return;
                }
                await navigator.clipboard.writeText(shareData.url);
                alert('Invite link copied.');
            } catch (error) {
                if (error.name !== 'AbortError') window.prompt('Copy your invite link:', shareData.url);
            }
        }

        function renderLocalScores() {
            const list = document.getElementById('dashboard-score-list');
            if (!list) return;
            updatePracticeDashboard();

            const scores = readPracticeScores().filter(result =>
                !result.playerEmail || result.playerEmail.toLowerCase() === activeUser.email.toLowerCase()
            ).slice(0, 3);
            list.replaceChildren();

            if (!scores.length) {
                const emptyState = document.createElement('p');
                emptyState.className = 'rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400';
                emptyState.textContent = 'Your completed score trials will appear here.';
                list.appendChild(emptyState);
                return;
            }

            scores.forEach(result => {
                const row = document.createElement('div');
                row.className = 'flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-cardBg px-4 py-3';
                const info = document.createElement('div');
                info.className = 'min-w-0';
                const gameName = document.createElement('p');
                gameName.className = 'truncate text-xs font-bold';
                gameName.textContent = result.game || 'OddZone Sky Patrol';
                const date = document.createElement('p');
                date.className = 'mt-1 text-[10px] text-slate-500';
                date.textContent = new Date(result.completedAt).toLocaleString();
                const score = document.createElement('p');
                score.className = 'shrink-0 font-mono text-sm font-extrabold text-accentGreen';
                score.textContent = `${Number(result.score || 0).toLocaleString()} pts`;
                info.append(gameName, date);
                row.append(info, score);
                list.appendChild(row);
            });
        }

        async function renderRemoteScores() {
            const list = document.getElementById('remote-score-list');
            if (!list) return;

            const client = getSupabaseAuthClient();
            if (!client) {
                list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400">Sign in to view live player results.</p>';
                return;
            }

            try {
                // The bets mirror has one row per settled match; reading the
                // two challenge rows duplicated each result and included
                // unsubmitted scores in the public results list.
                let { data, error } = await client
                    .from('bets')
                    .select('id, game_title, game_id, score, creator_score, opponent_score, stake, status, created_at, user_id')
                    .eq('status', 'matched')
                    .order('created_at', { ascending: false })
                    .limit(10);

                if (error || !data || data.length === 0) {
                    const fallback = await client
                        .from('stake_challenges')
                        .select('id, game_id, score, stake, status, created_at, user_id, score_submitted_at')
                        .eq('status', 'matched')
                        .not('score_submitted_at', 'is', null)
                        .order('created_at', { ascending: false })
                        .limit(10);
                    if (!fallback.error) data = fallback.data;
                }

                list.replaceChildren();

                if (!data || !data.length) {
                    const emptyState = document.createElement('p');
                    emptyState.className = 'rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400';
                    emptyState.textContent = 'No recent scores from other players yet.';
                    list.appendChild(emptyState);
                    return;
                }

                data.forEach(rowData => {
                    const result = {
                        ...rowData,
                        game: rowData.game_title,
                        score: Math.max(
                            Number(rowData.creator_score ?? rowData.score ?? 0),
                            Number(rowData.opponent_score ?? 0)
                        )
                    };
                    const row = document.createElement('div');
                    row.className = 'flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-cardBg px-4 py-3';
                    const info = document.createElement('div');
                    info.className = 'min-w-0';
                    const gameTitle = result.game || (GAME_CATALOG.find(g => g.id === result.game_id)?.title) || result.game_id || 'Arcade Match';
                    const gameName = document.createElement('p');
                    gameName.className = 'truncate text-xs font-bold text-white';
                    gameName.textContent = gameTitle;
                    const date = document.createElement('p');
                    date.className = 'mt-1 text-[10px] text-slate-500';
                    date.textContent = result.created_at ? new Date(result.created_at).toLocaleString() : 'Recent';
                    const score = document.createElement('p');
                    score.className = 'shrink-0 font-mono text-sm font-extrabold text-cyan-300';
                    score.textContent = `${Number(result.score || 0).toLocaleString()} pts`;
                    info.append(gameName, date);
                    row.append(info, score);
                    list.appendChild(row);
                });
            } catch (e) {
                console.warn('Error fetching remote scores:', e);
                list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400">Unable to load remote scores right now.</p>';
            }
        }

        function renderDashboardScores() {
            renderLocalScores();
            renderRemoteScores();
            renderLocalScoreLeaderboard();
            if (typeof window.loadPendingBets === 'function') {
                window.loadPendingBets();
            }
        }

        function renderPracticeLeaderboardRows(list, entries, emptyMessage) {
            list.replaceChildren();
            if (!entries.length) {
                const emptyState = document.createElement('p');
                emptyState.className = 'rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400';
                emptyState.textContent = emptyMessage;
                list.appendChild(emptyState);
                return;
            }

            entries.forEach((entry, index) => {
                const row = document.createElement('div');
                row.className = 'flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-cardBg px-4 py-3';
                const info = document.createElement('div');
                info.className = 'min-w-0';
                const player = document.createElement('p');
                player.className = 'truncate text-xs font-semibold';
                player.textContent = `${index + 1}. ${entry.player_name || entry.playerName || 'Player'}`;
                const game = document.createElement('p');
                game.className = 'mt-1 truncate text-[10px] text-slate-500';
                game.textContent = GAME_CATALOG.find(candidate => candidate.id === entry.game_id || candidate.id === entry.gameId)?.title || 'Practice';
                const score = document.createElement('p');
                score.className = 'shrink-0 font-mono text-sm font-extrabold text-accentGreen';
                score.textContent = `${Number(entry.score || 0).toLocaleString()} pts`;
                info.append(player, game);
                row.append(info, score);
                list.appendChild(row);
            });
        }

        function renderLocalScoreLeaderboard() {
            const list = document.getElementById('local-score-leaderboard');
            if (!list) return;
            const scope = document.getElementById('practice-leaderboard-scope');
            const client = getSupabaseAuthClient();
            if (scope) scope.textContent = client ? 'Global' : 'This device';
            if (client) {
                if (practiceLeaderboardCache.has('all')) {
                    renderPracticeLeaderboardRows(list, practiceLeaderboardCache.get('all'), 'No practice scores have been posted yet.');
                    return;
                }
                if (practiceLeaderboardRequests.has('all')) return;
                list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-slate-400">Loading global scores…</p>';
                practiceLeaderboardRequests.add('all');
                client.rpc('get_practice_leaderboard', { p_game_id: null })
                    .then(({ data, error }) => {
                        if (error) throw error;
                        const entries = Array.isArray(data) ? data : [];
                        practiceLeaderboardCache.set('all', entries);
                        renderPracticeLeaderboardRows(list, entries, 'No practice scores have been posted yet.');
                    })
                    .catch(error => {
                        console.warn('Could not load the global practice leaderboard:', error);
                        list.innerHTML = '<p class="rounded-xl border border-white/10 bg-cardBg px-4 py-3 text-xs text-rose-300">Global practice scores could not be loaded.</p>';
                    })
                    .finally(() => practiceLeaderboardRequests.delete('all'));
                return;
            }

            const scores = readPracticeScores()
                .filter(result => Number.isSafeInteger(result.score) && result.score >= 0)
                .sort((first, second) => second.score - first.score)
                .slice(0, 10);
            renderPracticeLeaderboardRows(list, scores, 'Complete a score trial to appear here.');
        }

        function getWithdrawalStatusLabel(status) {
            const normalized = String(status || '').toLowerCase();
            if (normalized === 'approved' || normalized === 'completed') return 'Completed';
            if (normalized === 'pending' || normalized === 'processing') return 'Processing';
            if (normalized === 'sent' || normalized === 'sent_to_bank') return 'Sent to Bank';
            if (normalized === 'rejected') return 'Declined';
            return status || 'Processing';
        }

        function renderWalletTransactions() {
            const list = document.getElementById('wallet-transaction-list');
            if (!list) return;

            const transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
            if (!transactions.length) {
                list.innerHTML = `
                    <div class="bg-cardBg p-4 rounded-2xl border border-white/10">
                        <p class="font-bold text-sm">No wallet activity yet</p>
                        <p class="mt-1 text-[10px] text-slate-400">Deposits, withdrawals, and match settlements will show here.</p>
                    </div>
                `;
            } else {
                list.innerHTML = transactions.map(transaction => {
                    const isPositive = transaction.type === 'deposit' || transaction.type === 'bonus';
                    const sign = isPositive ? '+' : '-';
                    const colorClass = isPositive ? 'text-accentGreen' : 'text-rose-400';
                    const icon = transaction.type === 'withdrawal' ? 'fa-arrow-up' : 'fa-arrow-down';
                    const detail = transaction.detail || 'Just now';
                    return `
                        <div class="bg-cardBg p-4 rounded-2xl border border-white/10 flex justify-between items-center">
                            <div class="flex items-center space-x-3">
                                <div class="w-10 h-10 rounded-xl ${isPositive ? 'bg-accentGreen/10 text-accentGreen' : 'bg-rose-500/10 text-rose-400'} flex items-center justify-center">
                                    <i class="fa-solid ${icon}"></i>
                                </div>
                                <div>
                                    <p class="font-bold text-sm">${transaction.title}</p>
                                    <p class="text-[10px] text-slate-400">${detail}</p>
                                </div>
                            </div>
                            <span class="font-bold ${colorClass} text-sm">${sign}₦${Number(transaction.amount).toLocaleString()}</span>
                        </div>
                    `;
                }).join('');
            }

            const withdrawalPanel = document.getElementById('withdrawal-history-panel');
            const withdrawalList = document.getElementById('withdrawal-history-list');
            const withdrawals = JSON.parse(localStorage.getItem(STORAGE_KEYS.withdrawals) || '[]');
            if (withdrawalPanel && withdrawalList) {
                if (withdrawals.length) {
                    withdrawalPanel.classList.remove('hidden');
                    withdrawalList.innerHTML = withdrawals.map(withdrawal => {
                        const normalizedStatus = String(withdrawal.status || '').toLowerCase();
                        const statusClass = normalizedStatus === 'pending' || normalizedStatus === 'processing'
                            ? 'text-blue-400'
                            : normalizedStatus === 'failed' || normalizedStatus === 'rejected'
                                ? 'text-rose-400'
                                : 'text-accentGreen';
                        return `
                            <div class="bg-cardBg p-4 rounded-2xl border border-white/10">
                                <div class="flex justify-between items-center">
                                    <div>
                                        <p class="font-bold text-sm">${withdrawal.bankName}</p>
                                        <p class="text-[10px] text-slate-400">${withdrawal.accountNumber}</p>
                                    </div>
                                    <span class="text-xs font-bold ${statusClass}">${getWithdrawalStatusLabel(withdrawal.status)}</span>
                                </div>
                                <div class="mt-2 flex justify-between items-center text-xs text-slate-400">
                                    <span>₦${Number(withdrawal.amount).toLocaleString()}</span>
                                    <span>${new Date(withdrawal.time).toLocaleDateString()}</span>
                                </div>
                            </div>
                        `;
                    }).join('');
                } else {
                    withdrawalPanel.classList.add('hidden');
                }
            }
        }

        updateWalletDisplay();
        initializeSupabaseAuth();

        function setAuthStatus(message, isError = false) {
            const status = document.getElementById('auth-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-slate-400', !isError);
        }

        // ── REAL EMAIL OTP DELIVERY ───────────────────────────────────────────
        // Sends a genuine 6-digit code to the user's inbox (Gmail/Outlook/etc).
        //
        // Delivery uses EmailJS. To turn it on:
        //   1. Create a free account at https://www.emailjs.com
        //   2. Add an email service (e.g. Gmail) and connect your accoun
        //   3. Create a template with these variables:
        //        {{to_email}}  – recipient address
        //        {{to_name}}   – recipient display name
        //        {{otp_code}}  – the 6-digit code
        //        {{username}}  – the chosen gamer tag
        //   4. Put the three IDs below into supabase-config.js
        //
        // Until then the app refuses to issue a code rather than pretending one
        // was sent, so nobody can register with a code that was never emailed.
        const OTP_TTL_MS = 15 * 60 * 1000;
        const OTP_MAX_ATTEMPTS = 5;
        const OTP_RESEND_COOLDOWN_MS = 30 * 1000;

        function getEmailJsConfig() {
            const cfg = window.ODDZONE_CONFIG?.emailjs || {};
            return {
                serviceId: cfg.serviceId || '',
                templateId: cfg.templateId || '',
                publicKey: cfg.publicKey || '',
                welcomeTemplateId: cfg.welcomeTemplateId || ''
            };
        }

        function isEmailJsConfigured() {
            const { serviceId, templateId, publicKey } = getEmailJsConfig();
            return Boolean(serviceId && templateId && publicKey);
        }

        function generateOtpCode() {
            // Cryptographically random 6-digit code, zero-padded.
            const buf = new Uint32Array(2);
            (window.crypto || window.msCrypto).getRandomValues(buf);
            const n = (buf[0] * 4294967296 + buf[1]) % 1000000;
            return String(n).padStart(6, '0');
        }

        // Returns { sent: true } or { sent: false, reason } so the UI can be honest.
        async function sendOtpEmail(email, otpCode, username) {
            const { serviceId, templateId, publicKey } = getEmailJsConfig();

            if (!isEmailJsConfigured()) {
                console.warn('[OddZone] Email delivery is not configured — cannot send a real code.');
                return { sent: false, reason: 'not_configured' };
            }
            if (!window.emailjs) {
                return { sent: false, reason: 'sdk_missing' };
            }

            try {
                window.emailjs.init({ publicKey });
                await window.emailjs.send(serviceId, templateId, {
                    to_email: email,
                    to_name: username || 'Player',
                    otp_code: otpCode,
                    username: username || 'Player',
                    reply_to: email
                });
                return { sent: true };
            } catch (e) {
                console.warn('[OddZone] EmailJS send failed:', e);
                return { sent: false, reason: 'send_failed', detail: describeEmailJsError(e) };
            }
        }

        // EmailJS rejections are opaque objects ({text, status}), and the same
        // status can mean different things. Turn them into a reason we can act on
        // instead of a single generic "try again" message.
        function describeEmailJsError(err) {
            const text = String(err?.text || err?.message || err || '');
            const status = Number(err?.status || 0);
            if (/quota|limit|upgrade/i.test(text)) {
                return { kind: 'quota', status, text };
            }
            if (/template/i.test(text) && /not found|does not exist|invalid/i.test(text)) {
                return { kind: 'bad_template', status, text };
            }
            if (/service/i.test(text) && /not found|does not exist|invalid/i.test(text)) {
                return { kind: 'bad_service', status, text };
            }
            if (/origin|domain|cors|not allowed/i.test(text)) {
                return { kind: 'origin', status, text };
            }
            if (/too many|rate/i.test(text)) {
                return { kind: 'rate', status, text };
            }
            // A network-level failure (SDK blocked by an extension, offline,
            // firewall) usually arrives with no usable text at all.
            if (!text || /failed to fetch|networkerror|load failed/i.test(text)) {
                return { kind: 'network', status, text: text || 'no response from the email service' };
            }
            return { kind: 'unknown', status, text };
        }

        function isOtpExpired(pending) {
            return !pending || (Date.now() - (pending.timestamp || 0)) > OTP_TTL_MS;
        }

        // ── WELCOME EMAIL ──────────────────────────────────────────────────────
        // Sent once, after the account is actually created. Fire-and-forget:
        // the user's account is already valid, so a mail failure must never
        // block sign-up or show an error on the auth screen.
        async function sendWelcomeEmail(email, username) {
            const { serviceId, publicKey, welcomeTemplateId } = getEmailJsConfig();
            if (!isEmailJsConfigured() || !welcomeTemplateId) {
                console.warn('[OddZone] Welcome email skipped — welcome template not configured.');
                return { sent: false, reason: 'not_configured' };
            }
            if (!window.emailjs) return { sent: false, reason: 'sdk_missing' };

            try {
                window.emailjs.init({ publicKey });
                await window.emailjs.send(serviceId, welcomeTemplateId, {
                    to_email: email,
                    to_name: username || 'Player',
                    username: username || 'Player',
                    reply_to: email
                });
                console.log(`[OddZone] Welcome email sent to ${email}`);
                return { sent: true };
            } catch (e) {
                console.warn('[OddZone] Welcome email failed:', e);
                const detail = describeEmailJsError(e);
                // The OTP already proved this template path works, so a welcome
                // failure is almost always the welcome template ID being wrong.
                return { sent: false, reason: 'send_failed', detail };
                return { sent: false, reason: 'send_failed', detail: String(e?.message || e) };
            }
        }


        // ── IN-APP NOTIFICATION HELPER ────────────────────────────────────────
        function addInAppNotification(title, body, type = 'info', notificationId = null, eventKey = null, challengeId = null) {
            const key = 'oddzone-user-notifications';
            const notifs = JSON.parse(localStorage.getItem(key) || '[]');
            const id = notificationId || 'notif-' + Date.now();
            if (notifs.some(notification => notification.id === id
                || (eventKey && notification.eventKey === eventKey))) return;
            notifs.unshift({
                id,
                title,
                body,
                type,
                read: false,
                timestamp: Date.now(),
                timeLabel: 'Just now',
                eventKey,
                challengeId
            });
            localStorage.setItem(key, JSON.stringify(notifs.slice(0, 50)));
            updateNotificationBadge();
        }

        function updateNotificationBadge() {
            const badge = document.getElementById('notif-badge');
            if (!badge) return;
            const localNotifications = getStoredNotifications();
            const serverEventKeys = new Set(remoteDuelNotifications.map(notification => notification.eventKey));
            const notifications = [...remoteDuelNotifications,
                ...localNotifications.filter(notification => !serverEventKeys.has(notification.eventKey))];
            const unread = notifications.filter(notification => !notification.read).length;
            badge.textContent = unread > 99 ? '99+' : String(unread);
            badge.classList.toggle('hidden', unread === 0);
        }


        function getSupabaseAuthClient() {
            if (supabaseAuthClient) return supabaseAuthClient;
            const sharedClient = window.supabaseClientInstance;
            if (sharedClient?.auth?.getSession && sharedClient?.from) {
                supabaseAuthClient = sharedClient;
                return supabaseAuthClient;
            }
            const config = window.ODDZONE_CONFIG?.supabase || window.ODDZONE_SUPABASE_CONFIG || {};
            if (!window.supabase?.createClient || !config.url || !config.anonKey) return null;
            supabaseAuthClient = window.supabase.createClient(config.url, config.anonKey, {
                auth: { autoRefreshToken: true, detectSessionInUrl: true, persistSession: true }
            });
            return supabaseAuthClient;
        }

        async function runWithFreshSupabaseSession(client, operation) {
            let result = await operation();
            if (!result?.error || !/jwt expired|token is expired/i.test(result.error.message || '')) {
                return result;
            }

            const { data, error } = await client.auth.refreshSession();
            if (error || !data?.session) {
                throw new Error('Your login session expired. Please sign out and sign back in, then retry the challenge.');
            }

            result = await operation();
            if (result?.error && /jwt expired|token is expired/i.test(result.error.message || '')) {
                throw new Error('Your login session expired. Please sign out and sign back in, then retry the challenge.');
            }
            return result;
        }

        function showAuthenticatedApp(user, walletBalance) {
            const email = (user.email || '').toLowerCase();
            const metadata = user.user_metadata || {};
            const name = user.name || metadata.username || metadata.full_name || metadata.name || email.split('@')[0] || 'Player';
            const totalBalance = Number(walletBalance ?? user.walletBalance ?? 0);
            const suppliedBonusBalance = user.bonusBalance == null ? null : Number(user.bonusBalance);
            const cashBalance = Number(user.cashBalance ?? Math.max(0, totalBalance - (suppliedBonusBalance ?? 0)));
            enterApp({
                id: user.id || null,
                name,
                email,
                photo: user.photo || metadata.avatar_url || null,
                isGuest: Boolean(user.isGuest),
                walletBalance: totalBalance,
                cashBalance,
                bonusBalance: suppliedBonusBalance ?? Math.max(0, totalBalance - cashBalance),
                bonusWagerProgress: user.bonusWagerProgress || 0,
                bonusWagerTarget: user.bonusWagerTarget || 0
            });
        }

        async function syncUserProfile(user) {
            const email = (user.email || '').toLowerCase();
            const metadata = user.user_metadata || {};
            const username = metadata.username || metadata.full_name || metadata.name || email.split('@')[0] || 'Player';
            if (activeUser.id !== user.id) {
                serverPracticeXp = null;
                serverPracticeXpClaimedOn = null;
                serverPracticeScores = null;
                practiceLeaderboardCache.clear();
            }
            let walletBalance = 0;
            let cashBalance = 0;
            let bonusBalance = 0;
            let bonusWagerProgress = 0;
            let bonusWagerTarget = 0;
            let localUser = null;

            const client = getSupabaseAuthClient();
            if (client && user.id) {
                try {
                    const { data: profile, error } = await client
                        .from('profiles')
                        .select('*')
                        .eq('id', user.id)
                        .maybeSingle();

                    if (profile) {
                        walletBalance = Number(profile.wallet_balance || 0);
                        const profileCash = profile.cash_balance == null ? null : Number(profile.cash_balance);
                        const profileBonus = profile.bonus_balance == null ? null : Number(profile.bonus_balance);
                        cashBalance = profileCash ?? Math.max(0, walletBalance - (profileBonus ?? 0));
                        bonusBalance = profileBonus ?? Math.max(0, walletBalance - cashBalance);
                        bonusWagerProgress = Number(profile.bonus_wager_progress || 0);
                        bonusWagerTarget = Number(profile.bonus_wager_target || 0);
                        serverPracticeXp = Number(profile.practice_xp || 0);
                        serverPracticeXpClaimedOn = profile.practice_xp_claimed_on || null;
                        showAuthenticatedApp({
                            id: user.id,
                            name: profile.username || username,
                            email,
                            photo: profile.avatar_url || null,
                            isGuest: false,
                            cashBalance,
                            bonusBalance,
                            bonusWagerProgress,
                            bonusWagerTarget
                        }, walletBalance);
                        return;
                    } else {
                        // The server creates profiles with a zero wallet. A
                        // browser insert could otherwise choose its own balance.
                        const { data: ensuredBalance, error: ensureError } = await client.rpc('ensure_profile', {
                            p_username: username,
                            p_email: email
                        });
                        if (ensureError) throw ensureError;
                        walletBalance = Number(ensuredBalance || 0);
                        cashBalance = walletBalance;
                        serverPracticeXp = 0;
                        serverPracticeXpClaimedOn = null;
                        showAuthenticatedApp({
                            id: user.id,
                            name: username,
                            email,
                            isGuest: false,
                            cashBalance,
                            bonusBalance,
                            bonusWagerProgress,
                            bonusWagerTarget
                        }, walletBalance);
                        return;
                    }
                } catch (e) {
                    console.warn('Supabase profile query fallback:', e);
                }
            }

            // Fallback to local profile if offline or table not yet created
            if (!user.id) {
                const users = readUsers();
                localUser = users.find(u => u.email.toLowerCase() === email) || null;
                walletBalance = localUser?.walletBalance ?? walletBalance;
                cashBalance = Number(localUser?.cashBalance ?? walletBalance);
                bonusBalance = Number(localUser?.bonusBalance || 0);
                bonusWagerProgress = Number(localUser?.bonusWagerProgress || 0);
                bonusWagerTarget = Number(localUser?.bonusWagerTarget || 0);
            }

            showAuthenticatedApp({
                id: user.id || null,
                name: username,
                email,
                photo: localUser?.photo || null,
                isGuest: false,
                cashBalance,
                bonusBalance,
                bonusWagerProgress,
                bonusWagerTarget
            }, walletBalance);
        }

        function enterApp(user) {
            saveCurrentUserSession(user);
            userWalletBalance = Number(user.walletBalance || 0);
            const suppliedBonusBalance = user.bonusBalance == null ? null : Number(user.bonusBalance);
            userWalletCashBalance = Number(user.cashBalance ?? Math.max(0, userWalletBalance - (suppliedBonusBalance ?? 0)));
            userWalletBonusBalance = Number(suppliedBonusBalance ?? Math.max(0, userWalletBalance - userWalletCashBalance));
            userBonusWagerProgress = Number(user.bonusWagerProgress || 0);
            userBonusWagerTarget = Number(user.bonusWagerTarget || 0);
            document.getElementById('greeting-username').innerText = activeUser.name;
            document.getElementById('profile-name').innerText = activeUser.name;
            document.getElementById('profile-email').innerText = activeUser.email;
            const initials = (activeUser.name || 'OZ').substring(0, 2).toUpperCase();
            document.getElementById('user-avatar-initial').innerText = initials;
            document.getElementById('profile-initial').innerText = initials;
            updateUserAvatarsUI();
            const statusLabel = document.getElementById('account-status-label');
            if (statusLabel) {
                statusLabel.textContent = activeUser.isGuest ? 'Guest account' : 'Real account';
            }
            document.getElementById('view-welcome')?.classList.add('hidden');
            document.getElementById('view-auth').classList.add('hidden');
            document.getElementById('top-nav-bar').classList.remove('hidden');
            document.getElementById('bottom-nav').classList.remove('hidden');
            updateWalletDisplay();
            switchTab('home');
            renderDashboardScores();
            renderActiveChallenges();
            renderProfileStats();
            loadProfileFollowCounts();
            setAuthStatus('');
            if (activeUser.id && !activeUser.isGuest) {
                void loadPracticeAccountData();
                void loadDuelNotifications().catch(error => {
                    console.warn('Could not load duel notifications:', error);
                });
                subscribePoolTurnNotifications();
            }
            void updateNotificationUI();
            handlePendingPushRoute();
        }

        function showAuthScreen() {
            document.getElementById('settings-modal')?.classList.add('hidden');
            if (poolTurnNotificationsChannel) {
                const client = getSupabaseAuthClient();
                if (client) {
                    try { client.removeChannel(poolTurnNotificationsChannel); } catch (error) {
                        console.warn('Could not close the pool-turn notification channel:', error);
                    }
                }
                poolTurnNotificationsChannel = null;
            }
            activeUser = { name: 'Player_One', email: 'player@oddzone.local', isGuest: true };
            remoteDuelNotifications = [];
            updateNotificationBadge();
            userWalletBalance = 0;
            userWalletCashBalance = 0;
            userWalletBonusBalance = 0;
            userBonusWagerProgress = 0;
            userBonusWagerTarget = 0;
            serverPracticeXp = null;
            serverPracticeXpClaimedOn = null;
            serverPracticeScores = null;
            practiceDataLoadInProgress = false;
            practiceLeaderboardCache.clear();
            ['home', 'games', 'rewards', 'friends', 'wallet', 'profile'].forEach(tab => {
                document.getElementById(`view-${tab}`)?.classList.add('hidden');
            });
            document.getElementById('top-nav-bar')?.classList.add('hidden');
            document.getElementById('bottom-nav')?.classList.add('hidden');
            document.getElementById('view-welcome')?.classList.add('hidden');
            document.getElementById('view-auth')?.classList.remove('hidden');
        }

        async function initializeSupabaseAuth() {
            const client = getSupabaseAuthClient();
            if (!client) {
                restoreLocalSession();
                return;
            }
            client.auth.onAuthStateChange(async (event, session) => {
                if (session?.user) await syncUserProfile(session.user);
                else if (event === 'SIGNED_OUT') showAuthScreen();
            });
            try {
                const { data, error } = await client.auth.getSession();
                if (error) throw error;
                setAuthStatus('');
                if (data.session?.user) await syncUserProfile(data.session.user);
                else restoreLocalSession();
            } catch (error) {
                restoreLocalSession();
                if (!localStorage.getItem(STORAGE_KEYS.currentUser)) {
                    setAuthStatus(error.message || 'Cloud accounts unavailable. Use email login on this device.', true);
                }
            }
        }

        async function signInWithGoogle() {
            await signInWithProvider('google');
        }

        async function signInWithProvider(provider) {
            const client = getSupabaseAuthClient();
            if (!client) {
                setAuthStatus('Authentication service is not configured. Please check your Supabase settings.', true);
                return;
            }
            try {
                setAuthStatus('Connecting to Google sign-in...');
                const redirectUrl = (window.location.origin && window.location.origin !== 'null')
                    ? window.location.origin + window.location.pathname
                    : window.location.href.split('#')[0].split('?')[0];
                const { data, error } = await client.auth.signInWithOAuth({
                    provider: 'google',
                    options: {
                        redirectTo: redirectUrl,
                        skipBrowserRedirect: true
                    }
                });
                if (error) throw error;
                if (!data?.url) throw new Error('Supabase did not return a Google sign-in URL.');
                window.location.assign(data.url);
            } catch (error) {
                const message = error?.message || '';
                if (/unsupported provider|provider is not enabled/i.test(message)) {
                    setAuthStatus('Google sign-in is not enabled for this app yet. The site administrator must enable Google in Supabase Authentication settings and add the Google OAuth client credentials.', true);
                    return;
                }
                setAuthStatus(`Google Sign-In: ${message || 'Sign-in could not be started. Please try again.'}`, true);
            }
        }

        function saveCurrentUserSession(user) {
            // A guest is identified by BOTH the explicit flag and the reserved
            // @guest.oddzone.local email, so guest sessions saved before the
            // flag existed are still correctly treated as guests.
            const email = (user.email || 'player@oddzone.local').toLowerCase();
            activeUser = {
                id: user.id || null,
                name: user.name || (email ? email.split('@')[0] : 'Player'),
                email,
                photo: user.photo || getProfilePhoto({ id: user.id || null, email }),
                isGuest: Boolean(user.isGuest) || email.endsWith('@guest.oddzone.local'),
                walletBalance: Number(user.walletBalance || 0),
                cashBalance: Number(user.cashBalance ?? user.walletBalance ?? 0),
                bonusBalance: Number(user.bonusBalance || 0),
                bonusWagerProgress: Number(user.bonusWagerProgress || 0),
                bonusWagerTarget: Number(user.bonusWagerTarget || 0)
            };
            localStorage.setItem(STORAGE_KEYS.currentUser, JSON.stringify(activeUser));
            const navName = document.getElementById('nav-greeting-name');
            const friendInitials = document.getElementById('friend-initials');
            const friendName = document.getElementById('friend-invite-name');
            const initials = (activeUser.name || 'OZ').substring(0, 2).toUpperCase();
            if (navName) navName.innerText = activeUser.name;
            if (friendInitials) friendInitials.innerText = initials;
            if (friendName) friendName.innerText = `${activeUser.name}'s invite link`;
        }

        function readUsers() {
            try {
                const users = JSON.parse(localStorage.getItem(STORAGE_KEYS.users) || '[]');
                return Array.isArray(users) ? users : [];
            } catch (error) {
                return [];
            }
        }

        function writeUsers(users) {
            localStorage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
        }

        async function hashPassword(password) {
            const data = new TextEncoder().encode(password);
            const digest = await crypto.subtle.digest('SHA-256', data);
            return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
        }

        function restoreLocalSession() {
            try {
                const savedUser = JSON.parse(localStorage.getItem(STORAGE_KEYS.currentUser) || 'null');
                if (!savedUser?.email) return false;
                const foundUser = readUsers().find(user => user.email.toLowerCase() === savedUser.email.toLowerCase());
                enterApp(foundUser || savedUser);
                return true;
            } catch (error) {
                return false;
            }
        }

        function openWelcomeAuth(mode) {
            const wanted = mode === 'login' ? 'login' : 'signup';
            // Set the mode FIRST: switchAuthTab writes button labels and can
            // throw on a missing node, and the view swap must not depend on it.
            currentAuthMode = wanted;
            document.getElementById('view-welcome')?.classList.add('hidden');
            document.getElementById('view-auth')?.classList.remove('hidden');
            document.getElementById('main-scroll-area')?.scrollTo({ top: 0 });
            try {
                switchAuthTab(wanted);
            } catch (error) {
                // The view is already showing; a cosmetic tab failure must not
                // roll the navigation back or leave the click 'dead'.
                console.warn('Could not finish switching the auth tab:', error);
            }
        }

        function switchAuthTab(mode) {
            currentAuthMode = mode;
            const loginBtn = document.getElementById('tab-login-btn');
            const signupBtn = document.getElementById('tab-signup-btn');
            const nameField = document.getElementById('signup-name-field');
            const submitBtn = document.getElementById('auth-submit-btn');
            const passwordInput = document.getElementById('auth-password');

            // Password managers pick the wrong stored credential without this.
            if (passwordInput) {
                passwordInput.setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
            }
            // Always start each tab with the password masked.
            setPasswordVisibility(false);

            if (mode === 'login') {
                loginBtn.className = "tab-active flex-1 py-3 rounded-full text-sm font-bold transition";
                signupBtn.className = "flex-1 py-3 rounded-full text-sm font-semibold text-slate-400 transition";
                nameField.classList.add('hidden');
                submitBtn.innerText = "LOG IN TO ACCOUNT";
                submitBtn.className = 'w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-500 py-4 font-extrabold text-sm text-[#08110f] shadow-lg shadow-emerald-500/15 transition hover:brightness-105';
            } else {
                signupBtn.className = "tab-active flex-1 py-3 rounded-full text-sm font-bold transition";
                loginBtn.className = "flex-1 py-3 rounded-full text-sm font-semibold text-slate-400 transition";
                nameField.classList.remove('hidden');
                submitBtn.innerText = "CREATE ACCOUNT";
                submitBtn.className = 'w-full rounded-2xl bg-gradient-to-r from-brandPurple to-pink-600 py-4 font-extrabold text-sm text-white shadow-lg shadow-brandPurple/20 transition hover:brightness-105';
            }
        }

        let pendingSignupData = null;

        // Whether signup must confirm the email address with a 6-digit code.
        // Controlled by requireEmailVerification in supabase-config.js.
        function isEmailVerificationRequired() {
            return window.ODDZONE_CONFIG?.requireEmailVerification === true;
        }

        // ── PASSWORD VISIBILITY ───────────────────────────────────────────────
        function setPasswordVisibility(isVisible) {
            const input = document.getElementById('auth-password');
            if (!input) return;
            input.type = isVisible ? 'text' : 'password';
            const icon = document.getElementById('auth-password-toggle-icon');
            if (icon) icon.className = isVisible ? 'fa-solid fa-eye-slash text-sm' : 'fa-solid fa-eye text-sm';
            const btn = document.getElementById('auth-password-toggle');
            if (btn) {
                btn.setAttribute('aria-pressed', isVisible ? 'true' : 'false');
                btn.setAttribute('aria-label', isVisible ? 'Hide password' : 'Show password');
                btn.setAttribute('title', isVisible ? 'Hide password' : 'Show password');
            }
        }

        function togglePasswordVisibility() {
            const input = document.getElementById('auth-password');
            if (!input) return;
            setPasswordVisibility(input.type !== 'text');
        }

        function confirmSignupOtp() {
            const input = document.getElementById('signup-otp-input');
            const entered = (input?.value || '').trim().replace(/\D/g, '');
            if (!entered || entered.length !== 6) {
                setAuthStatus('Please enter the 6-digit verification code.', true);
                return;
            }
            if (!pendingSignupData) {
                setAuthStatus('No pending registration found. Please sign up again.', true);
                cancelSignupOtp();
                return;
            }
            if (isOtpExpired(pendingSignupData)) {
                setAuthStatus('That code has expired. Tap "Resend Code" to get a new one.', true);
                return;
            }
            if (!pendingSignupData.otp) {
                // The first send failed, so no valid code exists yet.
                setAuthStatus('No code has been sent yet. Tap "Resend Code" to email you one.', true);
                return;
            }

            // Constant-time-ish compare so a wrong code leaks no timing signal.
            const expected = String(pendingSignupData.otp);
            let mismatch = expected.length !== entered.length;
            for (let i = 0; i < Math.max(expected.length, entered.length); i++) {
                if (expected[i] !== entered[i]) mismatch = true;
            }
            if (mismatch) {
                pendingSignupData.attempts = (pendingSignupData.attempts || 0) + 1;
                const left = OTP_MAX_ATTEMPTS - pendingSignupData.attempts;
                if (left <= 0) {
                    setAuthStatus('Too many incorrect attempts. Tap "Resend Code" for a fresh code.', true);
                    cancelSignupOtp();
                    return;
                }
                setAuthStatus(`Incorrect verification code. ${left} attempt${left === 1 ? '' : 's'} left.`, true);
                return;
            }

            createSignedUpAccount(pendingSignupData);
        }

        // Creates the account and drops the user straight into the app.
        // Shared by the verification-code path and the direct sign-up path so
        // both produce exactly the same account.
        function createSignedUpAccount(signup) {
            const users = readUsers();
            if (users.some(user => user.email.toLowerCase() === signup.email)) {
                setAuthStatus('That email already has an account. Log in instead.', true);
                cancelSignupOtp();
                switchAuthTab('login');
                return;
            }

            const newUser = {
                name: signup.username,
                email: signup.email,
                passwordHash: signup.passwordHash,
                walletBalance: 0,
                emailVerified: true,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
            };
            users.push(newUser);
            writeUsers(users);

            // Welcome email — after the account exists, and never blocking.
            const welcomeEmail = signup.email;
            const welcomeName = signup.username;

            // Attempt to sync to Supabase if client is ready
            const supabaseClient = getSupabaseAuthClient();
            if (supabaseClient) {
                supabaseClient.auth.signUp({
                    email: signup.email,
                    password: signup.password,
                    options: { data: { username: signup.username } }
                }).then(({ data }) => {
                    if (data?.session?.user) {
                        showAuthenticatedApp(data.session.user, 0);
                    }
                }).catch(() => {});
            }

            cancelSignupOtp();
            enterApp(newUser);

            sendWelcomeEmail(welcomeEmail, welcomeName);
        }

        async function resendSignupOtp() {
            if (!pendingSignupData) return;
            const resendBtn = document.getElementById('otp-resend-btn');

            // Rate limit so the mail service isn't hammered by a stuck user.
            const sinceLast = Date.now() - (pendingSignupData.lastSentAt || 0);
            if (pendingSignupData.lastSentAt && sinceLast < OTP_RESEND_COOLDOWN_MS) {
                const wait = Math.ceil((OTP_RESEND_COOLDOWN_MS - sinceLast) / 1000);
                setAuthStatus(`Please wait ${wait}s before requesting another code.`, true);
                return;
            }

            if (resendBtn) {
                resendBtn.textContent = 'Sending…';
                resendBtn.disabled = true;
            }

            const newCode = generateOtpCode();
            const result = await sendOtpEmail(pendingSignupData.email, newCode, pendingSignupData.username);

            if (resendBtn) {
                resendBtn.disabled = false;
                resendBtn.textContent = 'Resend Code';
            }

            if (!result.sent) {
                setAuthStatus(otpDeliveryErrorMessage(result.reason, result.detail), true);
                return;
            }

            pendingSignupData.otp = newCode;
            pendingSignupData.timestamp = Date.now();
            pendingSignupData.attempts = 0;
            pendingSignupData.lastSentAt = Date.now();
            setAuthStatus(`✉️ New code sent to ${pendingSignupData.email}. It expires in 15 minutes.`);
        }

        function otpDeliveryErrorMessage(reason, detail) {
            if (reason === 'not_configured') {
                return '❌ Email delivery is not set up yet, so no code could be sent. An administrator needs to add their EmailJS keys in supabase-config.js.';
            }
            if (reason === 'sdk_missing') {
                return '❌ The email service failed to load. Check your connection and try again.';
            }
            if (reason === 'send_failed' && detail) {
                // A monthly quota is the common case and "try again" never
                // helps, so say what is actually wrong.
                if (detail.kind === 'quota') {
                    return '❌ The monthly email sending limit for this site has been reached, so no code could be sent. Please try again later.';
                }
                if (detail.kind === 'bad_template') {
                    return '❌ The verification email template could not be found. Please contact support.';
                }
                if (detail.kind === 'bad_service') {
                    return '❌ The email service could not be reached. Please contact support.';
                }
                if (detail.kind === 'origin') {
                    return '❌ Emails are not permitted from this site address yet. Please contact support.';
                }
                if (detail.kind === 'rate') {
                    return '❌ Too many emails were requested in a short time. Please wait a minute and try again.';
                }
                if (detail.kind === 'network') {
                    return '❌ Could not reach the email service. Check your internet connection, or disable any ad-blocker/privacy extension, then try again.';
                }
                // Stop hiding the reason: an unrecognised rejection is exactly
                // when the raw text is needed most.
                console.warn('[OddZone] Unrecognised EmailJS error:', detail);
                return `❌ Email service error${detail.status ? ` (${detail.status})` : ''}: ${detail.text || 'unknown reason'}`;
            }
            return '❌ We could not send the code right now. Please wait a moment and tap "Resend Code".';
        }


        // Moves the user onto the code screen. Shown both on success and on a
        // failed send, so "Resend Code" is always reachable.
        function showSignupOtpScreen(email) {
            const authForm = document.querySelector('#view-auth form');
            if (authForm) authForm.classList.add('hidden');
            const otpContainer = document.getElementById('signup-otp-container');
            const targetEmailEl = document.getElementById('otp-target-email');
            if (targetEmailEl) targetEmailEl.textContent = email;
            if (otpContainer) otpContainer.classList.remove('hidden');
            const otpInput = document.getElementById('signup-otp-input');
            if (otpInput) { otpInput.value = ''; otpInput.focus(); }
            const resendBtn = document.getElementById('otp-resend-btn');
            if (resendBtn) { resendBtn.textContent = 'Resend Code'; resendBtn.disabled = false; }
        }

        function cancelSignupOtp() {
            pendingSignupData = null;
            document.getElementById('signup-otp-container')?.classList.add('hidden');
            const authForm = document.querySelector('#view-auth form');
            if (authForm) authForm.classList.remove('hidden');
            const submitBtn = document.getElementById('auth-submit-btn');
            if (submitBtn) submitBtn.disabled = false;
            const resendBtn = document.getElementById('otp-resend-btn');
            if (resendBtn) { resendBtn.textContent = 'Resend Code'; resendBtn.disabled = false; }
            setAuthStatus('');
        }

        async function handleAuthSubmit(e) {
            e.preventDefault();
            const email = document.getElementById('auth-email').value.trim().toLowerCase();
            const password = document.getElementById('auth-password').value;
            const submitBtn = document.getElementById('auth-submit-btn');
            if (!email || !password) {
                setAuthStatus('Enter your email and password.', true);
                return;
            }
            if (password.length < 8) {
                setAuthStatus('Password must be at least 8 characters.', true);
                return;
            }

            const supabaseClient = getSupabaseAuthClient();
            if (submitBtn) submitBtn.disabled = true;

            try {
                if (currentAuthMode === 'signup') {
                    const username = document.getElementById('auth-username').value.trim();
                    if (!username || username.length < 3) {
                        setAuthStatus('Choose a username with at least 3 characters.', true);
                        if (submitBtn) submitBtn.disabled = false;
                        return;
                    }
                    const users = readUsers();
                    if (users.some(user => user.email.toLowerCase() === email)) {
                        setAuthStatus('That email already has an account. Log in instead.', true);
                        if (submitBtn) submitBtn.disabled = false;
                        switchAuthTab('login');
                        return;
                    }

                    const passwordHash = await hashPassword(password);

                    // Email verification is optional (see requireEmailVerification
                    // in supabase-config.js). When off, the account is created
                    // straight away so a flaky mail provider can never block
                    // someone from registering.
                    const needsCode = isEmailVerificationRequired();

                    if (!needsCode) {
                        createSignedUpAccount({ username, email, password, passwordHash });
                        if (submitBtn) submitBtn.disabled = false;
                        return;
                    }

                    const otpCode = generateOtpCode();

                    // Keep the pending details before sending. If the send
                    // fails, the user needs a way to retry from the code
                    // screen, and "Resend Code" reads from this.
                    pendingSignupData = {
                        username,
                        email,
                        password,
                        passwordHash,
                        otp: otpCode,
                        timestamp: Date.now(),
                        // Not yet sent, so no resend cooldown should apply.
                        lastSentAt: 0,
                        attempts: 0
                    };

                    // Only move to the code screen once a code has actually gone out.
                    if (submitBtn) {
                        submitBtn.disabled = true;
                        submitBtn.innerHTML = '<i class="fa-solid fa-paper-plane text-xs"></i><span>SENDING CODE…</span>';
                    }
                    const delivery = await sendOtpEmail(email, otpCode, username);
                    if (submitBtn) {
                        submitBtn.disabled = false;
                        submitBtn.innerText = 'CREATE ACCOUNT';
                    }
                    if (!delivery.sent) {
                        // Go to the code screen anyway so the user has the
                        // Resend button. Showing the error and returning to the
                        // form left them with no way to retry at all.
                        showSignupOtpScreen(email);
                        pendingSignupData.otp = null;
                        setAuthStatus(otpDeliveryErrorMessage(delivery.reason, delivery.detail), true);
                        return;
                    }

                    pendingSignupData.lastSentAt = Date.now();
                    showSignupOtpScreen(email);

                    // Send real email OTP via EmailJS or Supabase
                    setAuthStatus(`✉️ Verification code sent to ${email}. Check your inbox (and spam folder). It expires in 15 minutes.`);
                    if (submitBtn) submitBtn.disabled = false;
                    return;
                }

                // LOGIN FLOW
                setAuthStatus('Signing you in…');
                if (supabaseClient) {
                    try {
                        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
                        if (!error && data.session?.user) {
                            showAuthenticatedApp(data.session.user, 0);
                            return;
                        }
                    } catch (e) {}
                }

                const users = readUsers();
                const passwordHash = await hashPassword(password);
                const foundUser = users.find(user => user.email.toLowerCase() === email);
                const passwordMatches = foundUser && (
                    foundUser.passwordHash === passwordHash ||
                    foundUser.password === password
                );
                if (!foundUser || !passwordMatches) {
                    setAuthStatus('Incorrect email or password.', true);
                    return;
                }
                if (!foundUser.passwordHash) {
                    foundUser.passwordHash = passwordHash;
                    delete foundUser.password;
                    foundUser.updatedAt = new Date().toISOString();
                    writeUsers(users);
                }
                enterApp(foundUser);
            } catch (error) {
                setAuthStatus(error.message || 'Unable to complete sign-in.', true);
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        }

        async function sendPasswordReset() {
            const email = document.getElementById('auth-email').value.trim().toLowerCase();
            const password = document.getElementById('auth-password').value;
            if (!email) {
                setAuthStatus('Enter the email for your account first.', true);
                return;
            }
            const supabaseClient = getSupabaseAuthClient();
            if (supabaseClient) {
                try {
                    const redirectUrl = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : window.location.href;
                    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
                        redirectTo: redirectUrl
                    });
                    if (error) throw error;
                    setAuthStatus('Password reset email sent if that account exists.');
                } catch (error) {
                    setAuthStatus(error.message || 'Unable to send a reset email.', true);
                }
                return;
            }
            if (password.length < 8) {
                setAuthStatus('Type a new password of at least 8 characters, then tap Forgot again.', true);
                return;
            }
            const users = readUsers();
            const userIndex = users.findIndex(user => user.email.toLowerCase() === email);
            if (userIndex < 0) {
                setAuthStatus('No local account found for that email. Sign up instead.', true);
                return;
            }
            users[userIndex].passwordHash = await hashPassword(password);
            delete users[userIndex].password;
            users[userIndex].updatedAt = new Date().toISOString();
            writeUsers(users);
            setAuthStatus('Password updated. You can log in now.');
            switchAuthTab('login');
        }

        function switchTab(tabName) {
            const tabs = ['home', 'games', 'rewards', 'friends', 'wallet', 'profile', 'settings'];
            tabs.forEach(t => {
                const view = document.getElementById(`view-${t}`);
                const nav = document.getElementById(`nav-${t}`);
                if (view) view.classList.add('hidden');
                if (nav) nav.classList.toggle('is-active', t === tabName);
            });

            const selectedView = document.getElementById(`view-${tabName}`);
            if (selectedView) selectedView.classList.remove('hidden');
            if (tabName === 'profile') {
                renderProfileStats();
                loadProfileFollowCounts();
            }
            if (tabName === 'settings') {
                // Settings is a tab now: fill it with current values on entry,
                // exactly like the other primary tabs refresh themselves.
                refreshSettingsTab();
            }
            if (tabName === 'games') renderGameCards();
            if (tabName === 'wallet') {
                renderWalletTransactions();
                refreshWalletFromServer();
            }
            if (tabName === 'home') {
                renderHomePopularGames();
                renderHomeFeed();
                renderDashboardScores();
                renderWithdrawalTicker();
                renderActiveChallenges();
            }

            // Coming back to a screen should show current data, not whatever
            // happened to be there when it was left. The live socket keeps
            // things current while the screen is open; this closes the gap for
            // anything that changed while the player was on another tab.
            if (typeof fetchLiveFeed === 'function' && ['home', 'games', 'wallet'].includes(tabName)) {
                fetchLiveFeed().then(() => {
                    if (tabName === 'home' && typeof renderHomeFeed === 'function') renderHomeFeed();
                }).catch(() => {});
            }
            if (typeof loadPendingBets === 'function' && ['home', 'games'].includes(tabName)) {
                loadPendingBets();
            }
        }

        function openDepositModal() {
            document.getElementById('deposit-modal').classList.remove('hidden');
            setDepositAmount(1000, 'standard');
            updatePendingDepositUI();
        }
        function closeDepositModal() {
            document.getElementById('deposit-modal').classList.add('hidden');
            const msgEl = document.getElementById('deposit-status-msg');
            if (msgEl) msgEl.textContent = '';
        }
        function setDepositAmount(amount, tier = 'standard') {
            selectedDepositTier = tier;
            const input = document.getElementById('custom-deposit-input');
            if (input) input.value = amount;
            document.querySelectorAll('.deposit-offer-card').forEach(card => {
                const isActive = card.dataset.bonusTier === tier;
                card.classList.toggle('border-accentGreen', isActive);
                card.classList.toggle('bg-accentGreen/10', isActive);
                card.classList.toggle('border-white/10', !isActive);
            });
            const label = document.getElementById('deposit-pay-label');
            if (label) label.textContent = `Pay ₦${Number(amount).toLocaleString()} via Paystack`;
            updatePendingDepositUI();
        }
        function onCustomDepositChange(value) {
            const amount = Number(value) || 0;
            selectedDepositTier = 'standard';
            document.querySelectorAll('.deposit-offer-card').forEach(card => {
                card.classList.remove('border-accentGreen', 'bg-accentGreen/10');
                card.classList.add('border-white/10');
            });
            const label = document.getElementById('deposit-pay-label');
            if (label) label.textContent = amount > 0 ? `Pay ₦${amount.toLocaleString()} via Paystack` : 'Pay via Paystack';
            updatePendingDepositUI();
        }

        // Ask the server to confirm a Paystack payment and credit the wallet.
        //
        // Resolves with the server-confirmed cash and bonus credit, or throws
        // with a message safe to show the player. The balance is never changed
        // here — only verify-deposit (which checks the funds against Paystack)
        // is allowed to move money.
        //
        // Every failure is classified before it is shown. "Network error" used
        // to be the answer for a wrong anon key, an undeployed function, an
        // expired JWT and a dead connection alike, which made the message
        // useless for both the player and whoever has to debug it.
        const DEPOSIT_VERIFY_TIMEOUT_MS = 20000;

        function depositVerifyError(message, code, status) {
            const err = new Error(message);
            err.code = code;
            err.status = status || 0;
            return err;
        }

        // One fetch with an AbortController. A payment confirmation that hangs
        // forever is indistinguishable from a crash to the player, and on a
        // flaky mobile connection it is the most likely failure of all.
        async function postDepositVerification(url, options, timeoutMs) {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                return await fetch(url, { ...options, signal: controller.signal });
            } finally {
                clearTimeout(timer);
            }
        }

        async function verifyDepositWithServer(reference, expectedAmount, expectedBonusTier = 'standard') {
            const client = getSupabaseAuthClient();
            if (!client) {
                throw depositVerifyError('Could not reach the server. Check your connection and try again.', 'config');
            }

            let token = '';
            try {
                const { data: sessionData } = await client.auth.getSession();
                token = sessionData?.session?.access_token || '';
            } catch (e) {
                throw depositVerifyError('Could not read your session. Please log in again.', 'session');
            }
            if (!token) {
                throw depositVerifyError('Your session expired. Please log in again.', 'auth', 401);
            }

            const baseUrl = (window.ODDZONE_CONFIG?.supabase?.url)
                || 'https://csrfrzzpduhhzldirdfi.supabase.co';
            const anonKey = window.ODDZONE_CONFIG?.supabase?.anonKey || '';
            const url = `${baseUrl.replace(/\/$/, '')}/functions/v1/verify-deposit`;
            const requestOptions = {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                    'apikey': anonKey
                },
                body: JSON.stringify({
                    reference,
                    amount: expectedAmount,
                    bonus_tier: expectedBonusTier
                })
            };

            // A dropped connection is worth one automatic retry: the reference
            // is idempotent server-side, so re-sending it can never double-credit.
            let response;
            let lastTransportError = null;
            for (let attempt = 1; attempt <= 2; attempt++) {
                try {
                    response = await postDepositVerification(url, requestOptions, DEPOSIT_VERIFY_TIMEOUT_MS);
                    break;
                } catch (e) {
                    lastTransportError = e;
                    const aborted = e?.name === 'AbortError';
                    console.warn(`[OddZone] Deposit verify attempt ${attempt} failed:`, aborted ? 'timeout' : e?.message || e);
                    if (attempt === 1) await new Promise(r => setTimeout(r, 1200));
                }
            }

            if (!response) {
                const aborted = lastTransportError?.name === 'AbortError';
                throw depositVerifyError(
                    aborted
                        ? 'The payment confirmation timed out. Your card was not charged again — check your transaction history before retrying.'
                        : 'Network error while confirming your payment. Check your connection and try again.',
                    aborted ? 'timeout' : 'network'
                );
            }

            let body = {};
            let rawText = '';
            try {
                rawText = await response.text();
                body = rawText ? JSON.parse(rawText) : {};
            } catch (e) {
                // A non-JSON body is a real diagnostic, not noise: it is what an
                // HTML 404 (function not deployed) or a proxy error page looks like.
                console.warn('[OddZone] Deposit verify returned a non-JSON body:', rawText.slice(0, 200));
            }

            if (!response.ok) {
                if (response.status === 404) {
                    throw depositVerifyError(
                        'Payment confirmation is not available on the server yet. Your money is safe with Paystack — contact support with your reference.',
                        'not_deployed',
                        404
                    );
                }
                if (response.status === 401 || response.status === 403) {
                    throw depositVerifyError('Your session expired. Please log in again.', 'auth', response.status);
                }
                if (response.status === 402) {
                    throw depositVerifyError('Paystack has not confirmed this payment yet. Wait a few seconds and try again.', 'pending', 402);
                }
                if (response.status === 409) {
                    throw depositVerifyError('This payment has already been credited to your wallet.', 'duplicate', 409);
                }
                if (response.status >= 500) {
                    throw depositVerifyError('The payment service is having trouble right now. Please try again shortly.', 'server', response.status);
                }
                throw depositVerifyError(body?.error || 'We could not confirm this payment yet.', 'rejected', response.status);
            }

            const credited = Number(body.credited || 0);
            if (!Number.isFinite(credited) || credited <= 0) {
                throw depositVerifyError('The server did not report a credited amount. Your balance is unchanged.', 'bad_response', response.status);
            }
            const bonus = Number(body.bonus_credited || 0);
            if (!Number.isFinite(bonus) || bonus < 0) {
                throw depositVerifyError('The server returned an invalid bonus amount.', 'bad_response', response.status);
            }
            const walletValues = {
                balance: Number(body.wallet_balance),
                cashBalance: Number(body.cash_balance),
                bonusBalance: Number(body.bonus_balance),
                wagerProgress: Number(body.bonus_wager_progress),
                wagerTarget: Number(body.bonus_wager_target)
            };
            const hasWalletSnapshot = [
                body.wallet_balance,
                body.cash_balance,
                body.bonus_balance,
                body.bonus_wager_progress,
                body.bonus_wager_target
            ].some(value => value != null);
            if (hasWalletSnapshot && !Object.values(walletValues).every(value => Number.isSafeInteger(value) && value >= 0)) {
                throw depositVerifyError('The server returned an invalid wallet balance snapshot.', 'bad_response', response.status);
            }
            if (hasWalletSnapshot && walletValues.cashBalance + walletValues.bonusBalance !== walletValues.balance) {
                throw depositVerifyError('The server returned inconsistent wallet balances.', 'bad_response', response.status);
            }
            return {
                credited,
                bonus,
                bonusTier: String(body.bonus_tier || 'standard'),
                wallet: hasWalletSnapshot ? walletValues : null
            };
        }

        function pendingDepositStorageKey() {
            const userKey = activeUser?.id || activeUser?.email?.toLowerCase();
            return userKey ? `oddzone-pending-deposit:${userKey}` : '';
        }

        function getPendingDeposit() {
            const key = pendingDepositStorageKey();
            if (!key) return null;
            try {
                const pending = JSON.parse(localStorage.getItem(key) || 'null');
                return pending && typeof pending.reference === 'string'
                    && (pending.amount === null || (Number.isFinite(Number(pending.amount)) && Number(pending.amount) > 0))
                    ? pending
                    : null;
            } catch (error) {
                console.warn('[OddZone] Could not read pending deposit:', error);
                return null;
            }
        }

        function savePendingDeposit(reference, amount, bonusTier = 'standard') {
            const key = pendingDepositStorageKey();
            if (!key) return;
            try {
                localStorage.setItem(key, JSON.stringify({
                    reference,
                    amount: amount == null ? null : Number(amount),
                    bonusTier
                }));
            } catch (error) {
                console.warn('[OddZone] Could not save pending deposit:', error);
            }
        }

        function clearPendingDeposit() {
            const key = pendingDepositStorageKey();
            if (!key) return;
            try {
                localStorage.removeItem(key);
            } catch (error) {
                console.warn('[OddZone] Could not clear the confirmed deposit from local storage:', error);
            }
        }

        function setDepositStatus(message, isError = false) {
            const msgEl = document.getElementById('deposit-status-msg');
            if (msgEl) {
                msgEl.textContent = message;
                msgEl.style.color = isError ? '#f87171' : '#86efac';
            }
        }

        function updatePendingDepositUI() {
            const pending = getPendingDeposit();
            const payLabel = document.getElementById('deposit-pay-label');
            if (payLabel) {
                payLabel.textContent = pending
                    ? 'Retry payment confirmation'
                    : `Pay ₦${Number(document.getElementById('custom-deposit-input')?.value || 0).toLocaleString()} via Paystack`;
            }
        }

        let depositSuccessBalanceFrame = 0;
        let depositSuccessConfettiFrame = 0;
        let depositSuccessSparkleTimeout = 0;

        function clearDepositSuccessEffects() {
            if (depositSuccessBalanceFrame) cancelAnimationFrame(depositSuccessBalanceFrame);
            if (depositSuccessConfettiFrame) cancelAnimationFrame(depositSuccessConfettiFrame);
            if (depositSuccessSparkleTimeout) clearTimeout(depositSuccessSparkleTimeout);
            depositSuccessBalanceFrame = 0;
            depositSuccessConfettiFrame = 0;
            depositSuccessSparkleTimeout = 0;
            document.querySelector('.deposit-success-card')?.classList.remove('is-celebrating');
            const canvas = document.getElementById('deposit-success-confetti');
            const context = canvas?.getContext('2d');
            if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
        }

        function animateDepositSuccessBalance(balance) {
            const balanceEl = document.getElementById('deposit-success-balance');
            if (!balanceEl) return;
            const target = Math.max(0, Number(balance) || 0);
            const formatNaira = value => `₦${Math.round(value).toLocaleString()}`;
            const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            if (reduceMotion) {
                balanceEl.textContent = formatNaira(target);
                return;
            }
            balanceEl.textContent = formatNaira(0);
            const startedAt = performance.now();
            const duration = 700;
            const tick = now => {
                const progress = Math.min(1, (now - startedAt) / duration);
                const eased = 1 - Math.pow(1 - progress, 3);
                balanceEl.textContent = formatNaira(target * eased);
                if (progress < 1) {
                    depositSuccessBalanceFrame = requestAnimationFrame(tick);
                } else {
                    depositSuccessBalanceFrame = 0;
                }
            };
            depositSuccessBalanceFrame = requestAnimationFrame(tick);
        }

        function launchDepositSuccessConfetti() {
            const canvas = document.getElementById('deposit-success-confetti');
            const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            if (!canvas || reduceMotion) return;
            const bounds = canvas.getBoundingClientRect();
            const width = bounds.width;
            const height = bounds.height;
            const context = canvas.getContext('2d');
            if (!context || width <= 0 || height <= 0) return;

            const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
            canvas.width = Math.round(width * pixelRatio);
            canvas.height = Math.round(height * pixelRatio);
            context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
            const colors = ['#fbbf24', '#fde68a', '#34d399', '#10b981', '#22d3ee', '#67e8f9'];
            const particles = Array.from({ length: 72 }, () => {
                const angle = Math.random() * Math.PI * 2;
                const speed = 1.6 + Math.random() * 5.8;
                return {
                    x: width / 2,
                    y: height * 0.36,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed - 1.5,
                    gravity: 0.07 + Math.random() * 0.09,
                    size: 3 + Math.random() * 5,
                    rotation: Math.random() * Math.PI,
                    spin: (Math.random() - 0.5) * 0.18,
                    color: colors[Math.floor(Math.random() * colors.length)],
                    life: 1500 + Math.random() * 700
                };
            });
            const startedAt = performance.now();
            const draw = now => {
                const elapsed = now - startedAt;
                context.clearRect(0, 0, width, height);
                for (const particle of particles) {
                    const age = elapsed / particle.life;
                    if (age >= 1) continue;
                    particle.x += particle.vx;
                    particle.y += particle.vy;
                    particle.vy += particle.gravity;
                    particle.vx *= 0.992;
                    particle.rotation += particle.spin;
                    context.globalAlpha = Math.min(1, (1 - age) * 1.8);
                    context.fillStyle = particle.color;
                    context.save();
                    context.translate(particle.x, particle.y);
                    context.rotate(particle.rotation);
                    context.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 1.5);
                    context.restore();
                }
                context.globalAlpha = 1;
                if (elapsed < 2300) {
                    depositSuccessConfettiFrame = requestAnimationFrame(draw);
                } else {
                    context.clearRect(0, 0, width, height);
                    depositSuccessConfettiFrame = 0;
                }
            };
            depositSuccessConfettiFrame = requestAnimationFrame(draw);
        }

        function showDepositSuccessModal(credited) {
            const modal = document.getElementById('deposit-success-modal');
            if (!modal) {
                console.error('[OddZone] Deposit confirmed, but the success modal is missing from the page.');
                closeDepositModal();
                return;
            }

            const amount = Number(credited.credited || 0);
            const bonus = Number(credited.bonus || 0);
            const formatNaira = value => `₦${Number(value || 0).toLocaleString()}`;
            const amountEl = document.getElementById('deposit-success-amount');
            const balanceEl = document.getElementById('deposit-success-balance');
            const bonusPanel = document.getElementById('deposit-success-bonus-panel');
            const bonusCredit = document.getElementById('deposit-success-bonus-credit');
            const bonusBalance = document.getElementById('deposit-success-bonus-balance');
            const playthrough = document.getElementById('deposit-success-playthrough');
            if (amountEl) amountEl.textContent = formatNaira(amount);
            if (balanceEl) balanceEl.textContent = formatNaira(0);

            const hasBonusDetails = bonus > 0 || userWalletBonusBalance > 0 || userBonusWagerTarget > 0;
            bonusPanel?.classList.toggle('hidden', !hasBonusDetails);
            bonusCredit?.classList.toggle('hidden', bonus <= 0);
            if (bonusCredit && bonus > 0) {
                bonusCredit.textContent = `+${formatNaira(bonus)} Bonus Credited!`;
            }
            if (bonusBalance) {
                bonusBalance.textContent = `Bonus balance: ${formatNaira(userWalletBonusBalance)}`;
            }
            if (playthrough) {
                playthrough.textContent = userBonusWagerTarget > 0
                    ? `Unlock progress: ${formatNaira(userBonusWagerProgress)} / ${formatNaira(userBonusWagerTarget)} — Play match stakes against different opponents (6× bonus) to unlock for withdrawal.`
                    : '';
                playthrough.classList.toggle('hidden', userBonusWagerTarget <= 0);
            }

            clearDepositSuccessEffects();
            closeDepositModal();
            modal.classList.remove('hidden');
            modal.classList.add('is-open');
            modal.setAttribute('aria-hidden', 'false');
            document.querySelector('.deposit-success-card')?.classList.add('is-celebrating');
            animateDepositSuccessBalance(userWalletBalance);
            launchDepositSuccessConfetti();
            depositSuccessSparkleTimeout = setTimeout(() => {
                document.querySelector('.deposit-success-card')?.classList.remove('is-celebrating');
                depositSuccessSparkleTimeout = 0;
            }, 2700);
            document.getElementById('deposit-success-enter')?.focus();
        }

        function closeDepositSuccessModal(enterLobby = false) {
            clearDepositSuccessEffects();
            const modal = document.getElementById('deposit-success-modal');
            if (modal) {
                modal.classList.remove('is-open');
                modal.classList.add('hidden');
                modal.setAttribute('aria-hidden', 'true');
            }
            if (enterLobby) switchTab('home');
        }

        const depositSuccessModal = document.getElementById('deposit-success-modal');
        depositSuccessModal?.addEventListener('click', event => {
            if (event.target === depositSuccessModal) closeDepositSuccessModal();
        });
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && depositSuccessModal?.classList.contains('is-open')) {
                closeDepositSuccessModal();
            }
        });

        async function retryPendingDepositConfirmation(pendingOverride = null) {
            const pending = pendingOverride || getPendingDeposit();
            if (!pending) {
                updatePendingDepositUI();
                return;
            }
            const payButton = document.getElementById('btn-paystack-deposit');
            if (payButton) payButton.disabled = true;
            setDepositStatus(`Checking payment ${pending.reference}…`);
            try {
                const expectedAmount = pending.amount == null ? null : Number(pending.amount);
                const credited = await verifyDepositWithServer(
                    pending.reference,
                    expectedAmount,
                    pending.bonusTier || 'standard'
                );
                clearPendingDeposit();
                updatePendingDepositUI();
                if (credited.wallet) {
                    userWalletBalance = credited.wallet.balance;
                    userWalletCashBalance = credited.wallet.cashBalance;
                    userWalletBonusBalance = credited.wallet.bonusBalance;
                    userBonusWagerProgress = credited.wallet.wagerProgress;
                    userBonusWagerTarget = credited.wallet.wagerTarget;
                    updateWalletDisplay();
                }
                await refreshWalletFromServer();
                try {
                    const transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
                    if (!Array.isArray(transactions)) throw new Error('The saved transaction history is not a list.');
                    if (!transactions.some(transaction => transaction.reference === pending.reference)) {
                        transactions.unshift({
                            title: 'Deposit via Paystack',
                            type: 'deposit',
                            amount: credited.credited,
                            detail: credited.bonus
                                ? `+₦${credited.bonus.toLocaleString()} ${credited.bonusTier} bonus · ${new Date().toLocaleString()}`
                                : new Date().toLocaleString(),
                            reference: pending.reference
                        });
                        localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(transactions.slice(0, 100)));
                    }
                } catch (historyError) {
                    console.error('[OddZone] Deposit was confirmed, but local transaction history could not be updated:', historyError);
                }
                showDepositSuccessModal(credited);
            } catch (err) {
                console.warn('[OddZone] Deposit verification failed:', err?.code || '', err?.status || '', err);
                setDepositStatus(
                    `${err?.message || 'We could not confirm this payment yet.'} Tap the Paystack button to retry this same payment. Reference: ${pending.reference}`,
                    true
                );
            } finally {
                if (payButton) payButton.disabled = false;
            }
        }

        function processPaystackDeposit() {
            if (getPendingDeposit()) {
                retryPendingDepositConfirmation();
                return;
            }
            const PAYSTACK_PUBLIC_KEY = window.ODDZONE_CONFIG?.paystack?.publicKey
                || 'pk_test_2266fed5ac96b7e91b9bbef5f500be972f4992e3';
            const amountNaira = Number(document.getElementById('custom-deposit-input')?.value || 0);
            const msgEl = document.getElementById('deposit-status-msg');
            function setDepMsg(text, isErr) {
                if (msgEl) { msgEl.textContent = text; msgEl.style.color = isErr ? '#f87171' : '#86efac'; }
            }
            if (!Number.isSafeInteger(amountNaira) || amountNaira < 500 || amountNaira > 10000000) {
                setDepMsg('Enter a whole-naira deposit between ₦500 and ₦10,000,000.', true); return;
            }
            const bonusOffers = { starter: 2000, pro: 5000, vip: 10000 };
            const bonusTier = selectedDepositTier || 'standard';
            if (bonusTier !== 'standard' && bonusOffers[bonusTier] !== amountNaira) {
                setDepMsg('Choose the exact deposit amount shown on the selected bonus offer.', true); return;
            }
            if (activeUser.isGuest) {
                setDepMsg('Log in to deposit real money.', true); return;
            }
            if (typeof PaystackPop === 'undefined') {
                setDepMsg('Paystack is not loaded. Check your internet connection.', true); return;
            }
            const ref = 'ODZ-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8).toUpperCase();
            let paymentCallbackReceived = false;
            const handler = PaystackPop.setup({
                key: PAYSTACK_PUBLIC_KEY,
                email: activeUser.email,
                amount: Math.round(amountNaira) * 100, // kobo
                currency: 'NGN',
                ref,
                metadata: {
                    user_id: activeUser.id || '',
                    bonus_tier: bonusTier,
                    custom_fields: [{ display_name: 'Username', variable_name: 'username', value: activeUser.name }]
                },
                callback(response) {
                    paymentCallbackReceived = true;
                    setDepMsg('Payment received. Verifying with Paystack…');

                    // The wallet is credited by the verify-deposit edge
                    // function, which asks Paystack whether the money actually
                    // arrived before touching the balance. It used to be
                    // credited right here from `amountNaira`, a value the
                    // player fully controls — opening DevTools and firing this
                    // callback minted any balance they liked.
                    const pending = {
                        reference: response.reference,
                        amount: amountNaira,
                        bonusTier
                    };
                    savePendingDeposit(pending.reference, pending.amount, pending.bonusTier);
                    updatePendingDepositUI();
                    retryPendingDepositConfirmation(pending);
                },
                onClose() {
                    if (!paymentCallbackReceived) {
                        setDepMsg('Payment window closed. No charge was made.', true);
                    }
                }
            });
            handler.openIframe();
        }

        function updateWalletDisplay() {
            const topBal = document.getElementById('wallet-balance');
            if (topBal) topBal.innerText = `₦${userWalletBalance.toLocaleString()}`;
            const largeBal = document.getElementById('wallet-display-large');
            if (largeBal) largeBal.innerText = `₦${userWalletBalance.toLocaleString()}`;
            const homeBalance = document.getElementById('wallet-home-balance');
            if (homeBalance) homeBalance.innerText = `₦${userWalletBalance.toLocaleString()}`;
            const cashBalance = document.getElementById('wallet-cash-balance');
            if (cashBalance) cashBalance.textContent = `₦${userWalletCashBalance.toLocaleString()}`;
            const bonusBalance = document.getElementById('wallet-bonus-balance');
            if (bonusBalance) bonusBalance.textContent = `₦${userWalletBonusBalance.toLocaleString()}`;
            const withdrawAvailable = document.getElementById('withdraw-max-balance');
            if (withdrawAvailable) withdrawAvailable.textContent = `₦${userWalletCashBalance.toLocaleString()}`;
            const progressWrap = document.getElementById('bonus-progress-wrap');
            const progressText = document.getElementById('bonus-progress-text');
            const progressBar = document.getElementById('bonus-progress-bar');
            const hasBonusProgress = userWalletBonusBalance > 0 || userBonusWagerTarget > 0;
            if (progressWrap) progressWrap.classList.toggle('hidden', !hasBonusProgress);
            if (progressText) {
                progressText.textContent = `Bonus Unlock Progress: ₦${userBonusWagerProgress.toLocaleString()} / ₦${userBonusWagerTarget.toLocaleString()} played (Against unique opponents)`;
            }
            if (progressBar) {
                const percent = userBonusWagerTarget > 0
                    ? Math.min(100, userBonusWagerProgress / userBonusWagerTarget * 100)
                    : 0;
                progressBar.style.width = `${percent}%`;
            }
            localStorage.setItem(STORAGE_KEYS.walletBalance, String(userWalletBalance));
            if (activeUser) {
                activeUser.walletBalance = userWalletBalance;
                activeUser.cashBalance = userWalletCashBalance;
                activeUser.bonusBalance = userWalletBonusBalance;
                activeUser.bonusWagerProgress = userBonusWagerProgress;
                activeUser.bonusWagerTarget = userBonusWagerTarget;
                localStorage.setItem(STORAGE_KEYS.currentUser, JSON.stringify(activeUser));
            }
            if (activeUser?.email) {
                const users = readUsers();
                const userIndex = users.findIndex(user => user.email.toLowerCase() === activeUser.email.toLowerCase());
                if (userIndex >= 0) {
                    users[userIndex].walletBalance = userWalletBalance;
                    users[userIndex].cashBalance = userWalletCashBalance;
                    users[userIndex].bonusBalance = userWalletBonusBalance;
                    users[userIndex].bonusWagerProgress = userBonusWagerProgress;
                    users[userIndex].bonusWagerTarget = userBonusWagerTarget;
                    writeUsers(users);
                }
            }
            updatePracticeRewardDisplay();
            renderWalletTransactions();
        }

        // Re-read the authoritative balance from the server.
        //
        // The server now owns the number (open_duel / settle_duel /
        // record_deposit all move money in Postgres), so after any of those
        // the local value is a guess that can drift. This pulls the truth back
        // down. For a signed-in user the server value wins; a guest has no
        // account, so the local value is all there is.
        async function refreshWalletFromServer() {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser || activeUser.isGuest || !activeUser.id) {
                updateWalletDisplay();
                return userWalletBalance;
            }
            try {
                const { data, error } = await client
                    .from('profiles')
                    .select('wallet_balance,cash_balance,bonus_balance,bonus_wager_progress,bonus_wager_target')
                    .eq('id', activeUser.id)
                    .single();
                if (error) throw error;
                const totalBalance = Number(data.wallet_balance);
                const cashFromServer = data.cash_balance == null ? null : Number(data.cash_balance);
                const bonusFromServer = data.bonus_balance == null ? null : Number(data.bonus_balance);
                const bonusBalance = bonusFromServer
                    ?? Math.max(0, totalBalance - (cashFromServer ?? userWalletCashBalance));
                const cashBalance = cashFromServer ?? Math.max(0, totalBalance - bonusBalance);
                if (![totalBalance, cashBalance, bonusBalance].every(Number.isFinite)
                    || totalBalance < 0 || cashBalance < 0 || bonusBalance < 0
                    || cashBalance + bonusBalance !== totalBalance) {
                    throw new Error('The server returned inconsistent wallet balances.');
                }
                userWalletBalance = totalBalance;
                userWalletCashBalance = cashBalance;
                userWalletBonusBalance = bonusBalance;
                userBonusWagerProgress = Number(data.bonus_wager_progress ?? userBonusWagerProgress);
                userBonusWagerTarget = Number(data.bonus_wager_target ?? userBonusWagerTarget);
                updateWalletDisplay();
            } catch (e) {
                // Keep the current value rather than flashing a wrong one.
                console.warn('Could not refresh wallet from server:', e);
            }
            return userWalletBalance;
        }

        function accountLookupMessage(result, bankName) {
            const message = String(result?.message || '').trim();
            return message
                ? 'Could not resolve this ' + (bankName || 'bank') + ' account: ' + message.slice(0, 100)
                : 'Could not resolve this ' + (bankName || 'bank') + ' account number.';
        }

        async function fetchLivePaystackAccountName(bankCode, accountNumber) {
            const client = getSupabaseAuthClient();
            if (!client) return { success: false, message: 'Bank verification is unavailable. Check your connection.' };
            const { data, error } = await client.functions.invoke('bank-verification', {
                body: { action: 'resolve_account', bank_code: String(bankCode || '').split('|')[0], account_number: accountNumber }
            });
            if (error || !data?.success || !data.data?.account_name) {
                let message = data?.error || error?.message || 'Could not resolve the bank account.';
                try {
                    const response = error?.context;
                    if (response?.clone) message = (await response.clone().json())?.error || message;
                } catch (parseError) {
                    console.warn('Could not parse Paystack account-resolution error:', parseError);
                }
                return { success: false, message };
            }
            return { success: true, account_name: String(data.data.account_name) };
        }

        const FALLBACK_PAYSTACK_BANKS = [
            { code: '044', name: 'Access Bank' },
            { code: '058', name: 'GTBank' },
            { code: '011', name: 'First Bank' },
            { code: '033', name: 'UBA' },
            { code: '057', name: 'Zenith Bank' },
            { code: '221', name: 'Stanbic IBTC' },
            { code: '232', name: 'Sterling Bank' },
            { code: '070', name: 'Fidelity Bank' },
            { code: '214', name: 'FCMB' },
            { code: '035', name: 'Wema Bank' },
            { code: '076', name: 'Polaris Bank' },
            { code: '032', name: 'Union Bank' },
            { code: '050', name: 'Ecobank' },
            { code: '999992', name: 'OPay' },
            { code: '999991', name: 'PalmPay' },
            { code: '090267', name: 'Kuda Bank' },
            { code: '50515', name: 'Moniepoint MFB' }
        ];
        let livePaystackBanks = null;
        let bankListLoadPromise = null;
        let bankListLastAttemptAt = 0;
        const BANK_LIST_RETRY_INTERVAL_MS = 60000;

        function normalizePaystackBankList(response) {
            const candidates = [
                response?.banks,
                response?.data?.banks,
                response?.data?.data?.banks,
                response?.data?.data,
                response?.data,
                response
            ];
            const items = candidates.filter(Array.isArray).flat();
            const seenCodes = new Set();
            return items.reduce((banks, item) => {
                if (!item || typeof item !== 'object' || item.active === false) return banks;
                const name = String(item.name ?? item.bank_name ?? '').trim();
                const code = String(item.code ?? item.bank_code ?? '').trim();
                if (!name || !/^\d{2,8}$/.test(code) || seenCodes.has(code)) return banks;
                seenCodes.add(code);
                banks.push({ code, name });
                return banks;
            }, []);
        }

        function mergePaystackBankLists(primary, fallback) {
            const banksByCode = new Map();
            [...primary, ...fallback].forEach(bank => {
                if (!banksByCode.has(bank.code)) banksByCode.set(bank.code, bank);
            });
            return Array.from(banksByCode.values());
        }

        function renderPaystackBankOptions(select, banks, preferredBankCode = '') {
            const previousCode = (select.value || '').split('|')[0];
            const wantedCode = String(preferredBankCode || previousCode || '').trim();
            const fragment = document.createDocumentFragment();
            fragment.appendChild(new Option('Select your bank', ''));
            banks.forEach(bank => fragment.appendChild(new Option(bank.name, bank.code + '|' + bank.name)));
            select.replaceChildren(fragment);
            const match = banks.find(bank => bank.code === wantedCode);
            if (match) select.value = match.code + '|' + match.name;
        }

        async function loadPaystackBankOptions(preferredBankCode = '') {
            const select = document.getElementById('withdraw-bank');
            if (!select) return;
            renderPaystackBankOptions(select, livePaystackBanks || FALLBACK_PAYSTACK_BANKS, preferredBankCode);
            if (livePaystackBanks) return;

            if (!bankListLoadPromise && Date.now() - bankListLastAttemptAt < BANK_LIST_RETRY_INTERVAL_MS) return;
            if (!bankListLoadPromise) {
                bankListLastAttemptAt = Date.now();
                bankListLoadPromise = (async () => {
                    const client = getSupabaseAuthClient();
                    if (!client) throw new Error('Bank lookup is unavailable. Check your connection.');
                    let timeoutId;
                    let result;
                    try {
                        result = await Promise.race([
                            client.functions.invoke('bank-verification', { body: { action: 'get_banks' } }),
                            new Promise((_, reject) => {
                                timeoutId = setTimeout(() => reject(new Error('Bank list lookup timed out.')), 10000);
                            })
                        ]);
                    } finally {
                        clearTimeout(timeoutId);
                    }
                    const fetchedBanks = normalizePaystackBankList(result.data);
                    if (!fetchedBanks.length && result.error) {
                        let message = result.data?.error || result.error.message || 'Could not load the bank list.';
                        try {
                            const response = result.error?.context;
                            if (response?.clone) message = (await response.clone().json())?.error || message;
                        } catch (parseError) {
                            console.warn('Could not parse bank-list error:', parseError);
                        }
                        throw new Error(message);
                    }
                    if (!fetchedBanks.length) throw new Error('The bank provider returned no usable banks.');
                    livePaystackBanks = mergePaystackBankLists(fetchedBanks, FALLBACK_PAYSTACK_BANKS);
                })();
            }

            try {
                await bankListLoadPromise;
            } catch (error) {
                console.warn('Using the built-in Nigerian bank list:', error);
            } finally {
                bankListLoadPromise = null;
                renderPaystackBankOptions(select, livePaystackBanks || FALLBACK_PAYSTACK_BANKS, preferredBankCode);
            }
        }

        let resolveAccountDebounce = null;
        async function resolveWithdrawAccountName() {
            clearTimeout(resolveAccountDebounce);
            const resolvedEl = document.getElementById('withdraw-resolved-name');
            const cardEl = document.getElementById('withdraw-account-card');
            const cardNameEl = document.getElementById('withdraw-card-acc-name');
            const cardBankEl = document.getElementById('withdraw-card-acc-bank');
            const accountInput = document.getElementById('withdraw-account');
            const bankSelect = document.getElementById('withdraw-bank');
            const accountNumber = (accountInput?.value || '').trim();
            const bankVal = bankSelect?.value || '';
            const [bankCode, bankName] = bankVal.split('|');
            if (!resolvedEl) return;
            if (!/^\d{10}$/.test(accountNumber) || !bankCode) {
                resolvedEl.textContent = '';
                cardEl?.classList.add('hidden');
                return;
            }
            resolvedEl.textContent = 'Verifying ' + bankName + ' account with Paystack…';
            resolvedEl.className = 'mt-1 text-[11px] font-semibold text-slate-400 min-h-4';
            cardEl?.classList.add('hidden');
            resolveAccountDebounce = setTimeout(async () => {
                let result;
                try {
                    result = await fetchLivePaystackAccountName(bankCode, accountNumber);
                } catch (error) {
                    console.warn('Paystack account resolution failed:', error);
                    result = { success: false, message: error?.message || 'Bank verification is temporarily unavailable.' };
                }
                if (accountInput.value.trim() !== accountNumber || bankSelect.value !== bankVal) return;
                if (result.success) {
                    if (cardNameEl) cardNameEl.textContent = result.account_name;
                    if (cardBankEl) cardBankEl.textContent = bankName + ' · ' + accountNumber;
                    cardEl?.classList.remove('hidden');
                    resolvedEl.textContent = 'Bank account name confirmed by Paystack.';
                    resolvedEl.className = 'mt-1 text-[11px] font-semibold text-emerald-300 min-h-4';
                } else {
                    cardEl?.classList.add('hidden');
                    resolvedEl.textContent = accountLookupMessage(result, bankName);
                    resolvedEl.className = 'mt-1 text-[11px] font-semibold text-amber-300 min-h-4';
                }
            }, 300);
        }

        function openWithdrawModal() {
            if (activeUser.isGuest || !activeUser.id) {
                alert('Please log in to your account to withdraw funds.');
                return;
            }
            loadPaystackBankOptions().catch(error => {
                console.error('Could not load Nigerian bank list:', error);
                const status = document.getElementById('withdraw-resolved-name');
                if (status) status.textContent = error?.message || 'Could not load the bank list.';
            });
            const maxEl = document.getElementById('withdraw-max-balance');
            if (maxEl) maxEl.textContent = '₦' + userWalletCashBalance.toLocaleString();
            const amountInput = document.getElementById('withdraw-amount');
            if (amountInput) amountInput.value = Math.min(userWalletCashBalance, 5000);
            document.getElementById('withdraw-account-card')?.classList.add('hidden');
            const status = document.getElementById('withdraw-resolved-name');
            if (status) status.textContent = '';
            const msg = document.getElementById('withdraw-status-msg');
            if (msg) msg.textContent = '';
            document.getElementById('withdraw-modal').classList.remove('hidden');
            void refreshWalletFromServer();
        }

        function closeWithdrawModal() {
            document.getElementById('withdraw-modal').classList.add('hidden');
        }

        async function submitWithdrawal() {
            const msgEl = document.getElementById('withdraw-status-msg');
            const submitBtn = document.getElementById('btn-submit-withdrawal');
            function setWdMsg(text, isErr) {
                if (msgEl) { msgEl.textContent = text; msgEl.style.color = isErr ? '#f87171' : '#86efac'; }
            }
            if (activeUser.isGuest || !activeUser.id) { setWdMsg('Log in to withdraw funds.', true); return; }
            const bankSelect = document.getElementById('withdraw-bank');
            const accountInput = document.getElementById('withdraw-account');
            const amountInput = document.getElementById('withdraw-amount');
            const [bankCode, bankName] = (bankSelect?.value || '').split('|');
            const accountNumber = (accountInput?.value || '').trim();
            const amount = Number(amountInput?.value || 0);
            if (!bankCode || !bankName) { setWdMsg('Select your bank.', true); return; }
            if (!/^\d{10}$/.test(accountNumber)) { setWdMsg('Enter a valid 10-digit account number.', true); return; }
            if (!Number.isSafeInteger(amount) || amount < 1000) {
                setWdMsg('Minimum withdrawal is ₦1,000. Enter a whole-naira amount.', true);
                return;
            }
            if (amount > userWalletCashBalance) {
                setWdMsg('Withdrawals can only use your withdrawable cash balance.', true);
                return;
            }
            const resolvedCard = document.getElementById('withdraw-account-card');
            const accountName = document.getElementById('withdraw-card-acc-name')?.textContent?.trim() || '';
            if (resolvedCard?.classList.contains('hidden') || !accountName) {
                setWdMsg('Resolve and confirm the bank account name before withdrawing.', true);
                return;
            }
            const client = getSupabaseAuthClient();
            if (!client) { setWdMsg('Could not reach the server. Check your connection.', true); return; }
            if (submitBtn) {
                submitBtn.disabled = true;
                submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-xs"></i><span>PROCESSING WITHDRAWAL…</span>';
            }
            setWdMsg('Verifying your account with Paystack…', false);
            const requestKey = 'oddzone-withdrawal-request:' + activeUser.id;
            let pendingRequest;
            try {
                pendingRequest = JSON.parse(localStorage.getItem(requestKey) || 'null');
            } catch (error) {
                console.error('Could not read the pending withdrawal reference:', error);
                setWdMsg('A previous withdrawal record could not be read. Contact support before withdrawing again.', true);
                if (submitBtn) submitBtn.disabled = false;
                return;
            }
            if (pendingRequest && (Number(pendingRequest.amount) !== amount
                || pendingRequest.bankCode !== bankCode || pendingRequest.accountNumber !== accountNumber)) {
                setWdMsg('A withdrawal is already processing. Retry it with the same amount and bank details before changing them.', true);
                if (submitBtn) submitBtn.disabled = false;
                return;
            }
            let requestId;
            try {
                requestId = typeof pendingRequest?.requestId === 'string'
                    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(pendingRequest.requestId)
                    ? pendingRequest.requestId
                    : createStakeRequestId();
                if (!pendingRequest || pendingRequest.requestId !== requestId) {
                    localStorage.setItem(requestKey, JSON.stringify({ requestId, amount, bankCode, accountNumber }));
                }
            } catch (error) {
                console.error('Could not prepare an idempotent withdrawal request:', error);
                setWdMsg(error?.message || 'Could not safely prepare the withdrawal. Please retry.', true);
                if (submitBtn) submitBtn.disabled = false;
                return;
            }
            try {
                const withdrawalRequest = client.functions.invoke('bank-verification', {
                    body: {
                        action: 'withdraw',
                        amount,
                        request_id: requestId,
                        bank_code: bankCode,
                        bank_name: bankName,
                        account_number: accountNumber
                    }
                });
                let timeoutId;
                const timeout = new Promise((_, reject) => {
                    timeoutId = setTimeout(() => reject(new Error(
                        'We could not confirm your withdrawal yet. Retry with the same amount and bank details to safely check its status.'
                    )), 30000);
                });
                let result;
                try {
                    result = await Promise.race([withdrawalRequest, timeout]);
                } finally {
                    clearTimeout(timeoutId);
                }
                const { data, error } = result;
                if (error || !data?.success || !data.withdrawal?.id) {
                    let message = data?.error || error?.message || 'The server could not confirm your withdrawal.';
                    try {
                        const response = error?.context;
                        if (response?.clone) message = (await response.clone().json())?.error || message;
                    } catch (parseError) {
                        console.warn('Could not read withdrawal error:', parseError);
                    }
                    throw new Error(message);
                }
                localStorage.removeItem(requestKey);
                const record = {
                    bankName,
                    bankCode,
                    accountNumber,
                    accountName: data.account_name || accountName,
                    amount,
                    status: data.withdrawal.status || 'pending',
                    reference: data.withdrawal.reference || requestId,
                    time: new Date().toISOString()
                };
                const withdrawals = JSON.parse(localStorage.getItem(STORAGE_KEYS.withdrawals) || '[]');
                withdrawals.unshift(record);
                localStorage.setItem(STORAGE_KEYS.withdrawals, JSON.stringify(withdrawals.slice(0, 50)));
                const transactions = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
                transactions.unshift({
                    title: 'Withdrawal — ' + bankName,
                    type: 'withdrawal',
                    amount,
                    detail: new Date().toLocaleString(),
                    reference: record.reference
                });
                localStorage.setItem(STORAGE_KEYS.transactions, JSON.stringify(transactions.slice(0, 100)));
                void refreshWalletFromServer().catch(error => {
                    console.warn('Could not refresh wallet after withdrawal:', error);
                });
                renderWalletTransactions();
                setWdMsg('₦' + amount.toLocaleString() + ' withdrawal received and processing. Bank transfer timing may vary. Reference: ' + record.reference);
                setTimeout(() => closeWithdrawModal(), 3000);
            } catch (error) {
                console.error('Withdrawal failed:', error);
                setWdMsg(error?.message || 'Could not complete the withdrawal. Please retry.', true);
            } finally {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<i class="fa-solid fa-arrow-up-from-bracket text-xs"></i><span>WITHDRAW</span>';
                }
            }
        }

        renderWalletTransactions();

        // ── GAME LAUNCH FUNCTIONS ─────────────────────────────────────────────

        function playPracticeMatch() {
            closeGameOptions();
            launchGameModule('practice');
        }

        function selectStakeAmount(amount) {
            selectedStakeAmount = Number(amount);
            const payout = Math.floor(selectedStakeAmount * 2 * (1 - RAKE_PERCENT / 100));
            // Update preset buttons
            document.querySelectorAll('.stake-btn').forEach(btn => {
                const isActive = Number(btn.dataset.stake) === selectedStakeAmount;
                btn.classList.toggle('active', isActive);
                btn.classList.toggle('border-amber-400', isActive);
                btn.classList.toggle('bg-amber-400/20', isActive);
                btn.classList.toggle('text-amber-200', isActive);
                btn.classList.toggle('border-white/10', !isActive);
                btn.classList.toggle('bg-darkBg', !isActive);
            });
            // Update display
            const dispAmt = document.getElementById('stake-display-amount');
            const dispPayout = document.getElementById('stake-payout-amount');
            const dispBtn = document.getElementById('stake-btn-amount');
            if (dispAmt) dispAmt.textContent = `₦${selectedStakeAmount.toLocaleString()}`;
            if (dispPayout) dispPayout.textContent = `₦${payout.toLocaleString()}`;
            if (dispBtn) dispBtn.textContent = selectedStakeAmount.toLocaleString();
        }

        // Keep preset shortcuts while allowing custom whole-naira stakes.
        const STAKE_PRESETS = [100, 500, 1000, 2000, 5000];
        const MIN_STAKE = 100;
        const MAX_STAKE = 10000000;

        function isValidStakeAmount(amount) {
            return Number.isSafeInteger(Number(amount))
                && Number(amount) >= MIN_STAKE
                && Number(amount) <= MAX_STAKE;
        }

        // Shared by stake validation and startStakeChallenge().
        function setStakeErr(msg) {
            const el = document.getElementById('stake-error-status');
            if (el) el.textContent = msg;
        }

        function createStakeRequestId() {
            if (!window.crypto?.getRandomValues) {
                throw new Error('Secure request IDs are unavailable in this browser.');
            }
            const bytes = new Uint8Array(16);
            window.crypto.getRandomValues(bytes);
            bytes[6] = (bytes[6] & 0x0f) | 0x40;
            bytes[8] = (bytes[8] & 0x3f) | 0x80;
            const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
            return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        }

        function getOrCreateStakeRequestId(storageKey) {
            let requestId = localStorage.getItem(storageKey);
            if (!requestId) {
                requestId = createStakeRequestId();
                localStorage.setItem(storageKey, requestId);
            }
            return requestId;
        }

        function readStakeOpenRequest(storageKey) {
            const saved = localStorage.getItem(storageKey);
            if (!saved) return null;
            try {
                const request = JSON.parse(saved);
                if (request?.requestId && request.gameId && Number.isSafeInteger(request.stake)) return request;
            } catch (error) {
                throw new Error('A previous stake request needs recovery. Clear browser storage only after confirming its server status.');
            }
            throw new Error('A previous stake request is incomplete and cannot be safely replaced.');
        }

        function getOrCreateStakeOpenRequest(storageKey, gameId, stake) {
            const existing = readStakeOpenRequest(storageKey);
            if (existing) return existing;
            const request = { requestId: createStakeRequestId(), gameId, stake };
            localStorage.setItem(storageKey, JSON.stringify(request));
            return request;
        }

        async function startStakeChallenge() {
            setStakeErr('');

            if (stakeOpenInProgress) return;
            if (activeUser.isGuest || !activeUser.id) {
                setStakeErr('You must be logged in to stake real money.');
                return;
            }
            const storageKey = `oddzone-pending-stake-open:${activeUser.id}`;
            let pendingRequest;
            try {
                pendingRequest = readStakeOpenRequest(storageKey);
            } catch (error) {
                setStakeErr(error?.message || 'Could not safely prepare the stake request.');
                return;
            }
            const requestGameId = pendingRequest?.gameId || selectedGameId;
            const requestStake = pendingRequest?.stake ?? selectedStakeAmount;
            const selectedGame = GAME_CATALOG.find(game => game.id === requestGameId);
            if (selectedGame?.supportsStake === false) {
                setStakeErr('Stake challenges are not available for this game yet.');
                return;
            }
            if (!isValidStakeAmount(requestStake)) {
                setStakeErr(`Enter a whole-naira stake from ₦${MIN_STAKE.toLocaleString()} to ₦${MAX_STAKE.toLocaleString()}.`);
                return;
            }

            const client = getSupabaseAuthClient();

            // The stake is debited server-side by open_duel(). Doing it in the
            // browser meant anyone could edit wallet_balance in DevTools and
            // stake money they did not have, so the client never writes the
            // balance itself any more.
            if (!client || !activeUser.id) {
                setStakeErr('Could not reach the server. Check your connection and try again.');
                return;
            }

            const button = document.getElementById('start-stake-challenge-btn');
            stakeOpenInProgress = true;
            if (button) button.disabled = true;
            try {
                const request = getOrCreateStakeOpenRequest(storageKey, requestGameId, requestStake);
                const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc('open_duel_once', {
                    p_game_id: requestGameId,
                    p_stake: requestStake,
                    p_request_id: request.requestId
                }));
                if (error) throw error;
                const balance = Number(data?.balance);
                const serverPayout = Number(data?.payout);
                if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(serverPayout)) {
                    throw new Error('The server did not return a complete stake confirmation.');
                }

                localStorage.removeItem(storageKey);
                await refreshWalletFromServer();

                selectedGameId = requestGameId;
                selectedGameTitle = selectedGame?.title || requestGameId;
                selectStakeAmount(requestStake);
                activeStakeChallenge = {
                    id: data.challenge_id,
                    gameId: requestGameId,
                    gameTitle: selectedGameTitle,
                    stake: requestStake,
                    payout: serverPayout,
                    status: data.status || 'playing',
                    opponentId: data.opponent_id || null,
                    // Whoever opened the duel is the host and breaks. Recorded
                    // so the seat decision never depends on opponent_id, which
                    // is "the other player" from BOTH sides.
                    creatorId: activeUser.id
                };

                closeGameOptions();
                beginDuelSearch(activeStakeChallenge);
            } catch (e) {
                console.warn('open_duel_once failed:', e);
                const raw = e?.message || '';
                if (/could not find the function|schema cache|does not exist|42P01|42883/i.test(raw)) {
                    setStakeErr('Betting is not available yet — apply the latest Supabase migrations before retrying.');
                } else {
                    setStakeErr(raw || 'Could not start the duel. Retry to safely check whether the stake was opened.');
                }
            } finally {
                stakeOpenInProgress = false;
                if (button) button.disabled = false;
            }
        }

        async function acceptStakeChallenge(challengeId, gameId, stake) {
            if (activeUser.isGuest || !activeUser.id) {
                throw new Error('Please log in to accept real-money 1v1 challenges.');
            }
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server. Check your connection and try again.');

            const storageKey = `oddzone-pending-stake-accept:${activeUser.id}:${challengeId}`;
            const requestId = getOrCreateStakeRequestId(storageKey);
            const { data, error } = await client.rpc('accept_duel_challenge', {
                p_challenge_id: String(challengeId),
                p_request_id: requestId
            });
            if (error) {
                if (isChallengeUnavailableError(error)) {
                    if (typeof window.loadPendingBets === 'function') {
                        await window.loadPendingBets('That challenge was already accepted or closed. The list is up to date.');
                    }
                    throw new Error('That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.');
                }
                throw error;
            }

            const balance = Number(data?.balance);
            const payout = Number(data?.payout);
            const confirmedStake = Number(data?.stake);
            const confirmedGameId = String(data?.game_id || '');
            const game = GAME_CATALOG.find(candidate => candidate.id === confirmedGameId);
            if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(payout)
                || !Number.isSafeInteger(confirmedStake) || !data?.opponent_id || !game) {
                throw new Error('The server did not return a complete challenge acceptance confirmation.');
            }

            localStorage.removeItem(storageKey);
            await refreshWalletFromServer();
            selectedGameId = confirmedGameId;
            selectedGameTitle = game.title;
            selectedGameUrl = game.path;
            selectStakeAmount(confirmedStake);
            activeStakeChallenge = {
                id: data.challenge_id,
                sharedMatchId: String(challengeId),
                myChallengeId: String(data.challenge_id),
                gameId: game.id,
                gameTitle: game.title,
                stake: confirmedStake,
                payout,
                status: data.status || 'queued',
                opponentId: data.opponent_id,
                opponentName: data.opponent_name || 'Opponent',
                opponentAvatar: data.opponent_avatar || ''
            };
            // The accepter is the guest (seat 1). The creator of this challenge
            // is the other participant — our own opponent_id — so record it as
            // the creator rather than letting buildGameQuery guess.
            activeStakeChallenge.creatorId = data.opponent_id ? String(data.opponent_id) : null;

            if (game.id === '8ball') {
                activeStakeChallenge.opponentScoreWaiting = true;
                closeGameOptions();
                closeMatchmakingModal();
                launchGameModule('stake');
                return;
            }
            beginDuelSearch(activeStakeChallenge);
        }

        // Pair the accepter with the existing stake challenge. The pool module
        // then loads the persistent table and enforces the saved turn in SQL.
        async function startPairedAsyncDuel(challengeId) {
            if (activeUser.isGuest || !activeUser.id) {
                throw new Error('Please log in to accept real-money 1v1 challenges.');
            }
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server. Check your connection and try again.');

            // The original challenge identifies the shared pool table. The
            // accepter's reciprocal challenge remains the settlement row.
            const token = String(challengeId);
            const { data, error } = await client.rpc('join_async_duel', {
                p_challenge_id: String(challengeId),
                p_match_id: token
            });
            if (error) throw error;
            if (!data || !Number.isFinite(Number(data.balance)) || !Number.isFinite(Number(data.payout))) {
                throw new Error('The server did not return a complete duel confirmation.');
            }

            const gameId = String(data.game_id || '8ball');
            const game = GAME_CATALOG.find(candidate => candidate.id === gameId);
            await refreshWalletFromServer();
            selectedGameId = gameId;
            selectedGameTitle = (game && game.title) || gameId;
            if (game) selectedGameUrl = game.path;
            selectStakeAmount(Number(data.stake));

            activeStakeChallenge = {
                id: String(data.challenge_id || challengeId),
                sharedMatchId: String(challengeId),
                myChallengeId: String(data.challenge_id || ''),
                gameId,
                gameTitle: selectedGameTitle,
                stake: Number(data.stake),
                payout: Number(data.payout),
                status: data.status || 'queued',
                opponentId: data.opponent_id || null,
                opponentName: data.opponent_name || 'Opponent',
                opponentAvatar: data.opponent_avatar || '',
                creatorId: data.opponent_id ? String(data.opponent_id) : null,
                opponentScoreWaiting: true,
                asyncRunId: token
            };

            closeMatchmakingModal();
            launchGameModule('stake');
        }

// ═══════════════════════════════════════════════════════════════════
        // Find-or-create matchmaking
        //
        //   beginDuelSearch()   claim_duel_opponent() -> matched | queued
        //   timer expires       begin_solo_play()     -> launch solo game
        //   realtime 'matched'  the deferred duel resolves and the result card shows
        //
        // The search window is deliberately randomised between 5 and 10
        // seconds. A fixed duration would mean every player in a quiet lobby
        // finishes searching at the same instant, so the fallback would always
        // fire in lockstep.
        // ═══════════════════════════════════════════════════════════════════
        // Stake-and-play-solo is the counterpart to that window: when nobody
        // claims the challenge it is played immediately, and the score waits
        // for a later opponent instead of a ticking clock.
        const DUEL_SEARCH_MIN_MS = 5000;
        const DUEL_SEARCH_MAX_MS = 10000;
        let activeDuelSearch = null; // { challengeId, startedAt, duration, timer, resolved }
        let duelChannel = null;

        function setMatchmakingText(title, sub) {
            const t = document.getElementById('matchmaking-status-title');
            const s = document.getElementById('matchmaking-status-sub');
            if (t && title) t.textContent = title;
            if (s && sub) s.textContent = sub;
        }

        function showSearchBar(visible) {
            const bar = document.getElementById('matchmaking-search-bar');
            if (bar) bar.classList.toggle('hidden', !visible);
        }

        function setSearchProgress(fraction) {
            const fill = document.getElementById('matchmaking-search-fill');
            if (fill) fill.style.width = `${Math.max(0, Math.min(100, fraction * 100))}%`;
        }

        function showOpponentCard(opts) {
            const card = document.getElementById('matchmaking-opponent-card');
            const nameEl = document.getElementById('matchmaking-opponent-name');
            const statusEl = document.getElementById('matchmaking-opponent-status');
            const avatarEl = document.getElementById('matchmaking-opponent-avatar');
            if (!card) return;
            card.classList.remove('hidden');
            if (nameEl) nameEl.textContent = opts.name || 'Opponent';
            if (statusEl && opts.status) statusEl.textContent = opts.status;
            if (avatarEl) {
                if (opts.avatar) {
                    // The avatar URL is user-controlled text, so quotes are
                    // escaped before it goes into an inline style value.
                    avatarEl.style.backgroundImage = `url("${String(opts.avatar).replace(/"/g, '&quot;')}")`;
                    avatarEl.style.backgroundSize = 'cover';
                    avatarEl.style.backgroundPosition = 'center';
                    avatarEl.innerHTML = '';
                } else {
                    avatarEl.style.backgroundImage = 'none';
                    avatarEl.innerHTML = '<i class="fa-solid fa-user text-slate-500"></i>';
                }
            }
        }

        function hideOpponentCard() {
            document.getElementById('matchmaking-opponent-card')?.classList.add('hidden');
        }

        // Kick off the 5-10 second search window for a freshly opened challenge.
        async function beginDuelSearch(challenge) {
            if (!challenge || !challenge.id) return;
            stopDuelSearch();

            const modal = document.getElementById('matchmaking-modal');
            const homeBtn = document.getElementById('matchmaking-home-btn');
            const doneBtn = document.getElementById('matchmaking-done-btn');
            const playMoreBtn = document.getElementById('matchmaking-play-more-btn');
            const breakdown = document.getElementById('matchmaking-score-breakdown');
            const retryBtn = document.getElementById('matchmaking-retry-score-btn');
            if (modal) modal.classList.remove('hidden');
            // SEARCHING: "Go to Home" only. The refund button appears once an
            // opponent is actually paired (onDuelOpponentFound).
            setMatchmakingActionButtons({ cancel: false });
            if (homeBtn) homeBtn.classList.remove('hidden');
            if (doneBtn) doneBtn.classList.add('hidden');
            if (playMoreBtn) playMoreBtn.classList.add('hidden');
            if (breakdown) breakdown.classList.add('hidden');
            if (retryBtn) retryBtn.classList.add('hidden');
            hideOpponentCard();
            setMatchmakingText(
                'Searching for Opponent...',
                `Looking for a player at ${challenge.gameTitle || challenge.gameId} for ₦${Number(challenge.stake).toLocaleString()}`
            );
            showSearchBar(true);
            setSearchProgress(0);

            const duration = DUEL_SEARCH_MIN_MS
                + Math.floor(Math.random() * (DUEL_SEARCH_MAX_MS - DUEL_SEARCH_MIN_MS + 1));

            const search = {
                challengeId: challenge.id,
                startedAt: Date.now(),
                duration,
                timer: null,
                resolved: false
            };
            activeDuelSearch = search;

            // requestAnimationFrame so the bar tracks real elapsed time rather
            // than drifting behind a fixed interval on a slow device.
            const tick = () => {
                if (activeDuelSearch !== search) return;
                const fraction = (Date.now() - search.startedAt) / search.duration;
                setSearchProgress(fraction);
                if (fraction < 1) requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);

            search.timer = setTimeout(() => onDuelSearchExpired(search), duration);

            // Ask the database whether anyone is already waiting. The UPDATE
            // inside this RPC is what realtime pushes to their dashboard.
            try {
                const client = getSupabaseAuthClient();
                const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc(
                    'claim_duel_opponent',
                    { p_challenge_id: challenge.id }
                ));
                if (error) throw error;
                if (data && data.matched) {
                    onDuelOpponentFound({
                        challenge_id: data.challenge_id,
                        opponent_id: data.opponent_id,
                        opponent_name: data.opponent_name,
                        opponent_avatar: data.opponent_avatar
                    }, challenge);
                }
            } catch (e) {
                console.warn('claim_duel_opponent failed:', e);
                // Not fatal. The timer still runs, so the worst case is the solo
                // fallback, and realtime can still deliver a late match.
                setMatchmakingText(
                    'Searching for Opponent...',
                    'Matchmaking is reconnecting. You will play solo if nobody joins.'
                );
            }
        }

        function stopDuelSearch() {
            if (!activeDuelSearch) return;
            clearTimeout(activeDuelSearch.timer);
            activeDuelSearch.resolved = true;
            activeDuelSearch = null;
        }

        // Someone was found before the timer ran out.
        function onDuelOpponentFound(opponent, challenge) {
            if (activeDuelSearch && activeDuelSearch.resolved) return;
            const target = challenge || activeStakeChallenge;
            // Ignore a push about a challenge that is not the one on screen.
            if (activeDuelSearch && target && activeDuelSearch.challengeId !== target.id) return;
            if (!target || target.matchIntroStarted) return;
            target.matchIntroStarted = true;
            stopDuelSearch();

            showSearchBar(false);
            setSearchProgress(1);
            // PAIRED: the match exists now, so cancelling it is a real action
            // again. NOTE: cancel_duel() still refuses a 'matched' row, so this
            // button resolves to "Challenge not cancelled" for a settled
            // pairing -- but it must be VISIBLE here, which is what the match
            // screen is meant to show once an opponent is found.
            setMatchmakingActionButtons({ cancel: true });
            showOpponentCard({
                name: opponent.opponent_name || 'Opponent',
                avatar: opponent.opponent_avatar || '',
                status: 'Opponent found!'
            });
            setMatchmakingText('Opponent Found!', 'Starting your match in 4 seconds...');
            if (target) {
                target.opponentId = opponent.opponent_id || null;
                const sharedPoolChallengeId = opponent.challenge_id
                    || (opponent.game_id === POOL_MATCH_GAME ? opponent.id : null);
                if (target.gameId === POOL_MATCH_GAME && sharedPoolChallengeId) {
                    target.sharedMatchId = String(sharedPoolChallengeId);
                    target.myChallengeId = String(target.id);
                    target.opponentScoreWaiting = true;
                    target.creatorId = opponent.opponent_id ? String(opponent.opponent_id) : null;
                }
            }

            // Both sides have to be in the game. A player who was already
            // playing keeps playing; the searching player launches now.
            //
            // The token check is load-bearing. This callback fires 900ms after
            // the pairing, and nothing stopped it from running if the player had
            // already moved on -- starting a new duel, or dismissing this one.
            // Without the check, the stale timer closed the NEW duel's modal
            // and cancelled its search shortly after it opened.
            const token = activeStakeChallenge;
            setTimeout(() => {
                if (activeStakeChallenge !== token || token !== target) return;
                closeMatchmakingModal();
                if (target && selectedGameId !== target.gameId) {
                    selectedGameId = target.gameId;
                    const entry = GAME_CATALOG.find(g => g.id === target.gameId);
                    selectedGameTitle = target.gameTitle || (entry && entry.title) || target.gameId;
                }
                launchGameModule('stake');
            }, 4000);
        }

        /* ══════════════════════════════════════════════════════════════
         * 8-BALL POOL: AUTO-MATCH ON OPEN
         *
         * Opening Pool first resumes this player's saved turn. Otherwise the
         * player accepts an open same-stake pool challenge or stakes a new one
         * and begins Turn 1 immediately. A saved turn stays open for matchmaking
         * while the player can return to the lobby and check status later.
         * ══════════════════════════════════════════════════════════════ */
        const POOL_MATCH_GAME = '8ball';
        const POOL_ROOM_STALE_MINUTES = 30;
        const POOL_TURN_DEADLINE_MS = 30 * 60 * 1000;
        const DUEL_RESPONSE_DEADLINE_MS = 30 * 60 * 1000;
        let poolStatusChallengeId = null;
        let poolTurnCountdownInterval = null;
        const poolTurnExpiryRefreshAt = new Map();
        let lastGlobalDuelReconcileAt = 0;
        let duelReconcileRpcUnavailable = false;
        let cachedStakeChallengeHistory = [];

        function getDuelMatchDeadlineMs(challenge, opponentSubmittedAt = null) {
            if (!challenge) return null;
            const serverDeadline = Date.parse(challenge.turn_expires_at || challenge.expires_at || '');
            if (Number.isFinite(serverDeadline)) return serverDeadline;
            if (!challenge.opponent_id) return null;
            const anchor = Date.parse(
                challenge.paired_at || challenge.score_submitted_at || opponentSubmittedAt || challenge.created_at || ''
            );
            return Number.isFinite(anchor) ? anchor + DUEL_RESPONSE_DEADLINE_MS : null;
        }

        async function reconcileExpiredDuels(challengeId = null, force = false) {
            if (duelReconcileRpcUnavailable) return null;
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id || activeUser.isGuest) return null;
            const now = Date.now();
            if (!challengeId && !force && now - lastGlobalDuelReconcileAt < 15000) return null;
            if (!challengeId) lastGlobalDuelReconcileAt = now;
            try {
                const { data, error } = await client.rpc('reconcile_duel_status', {
                    p_challenge_id: challengeId ? String(challengeId) : null
                });
                if (error) {
                    if (/could not find the function|schema cache|does not exist|42883/i.test(String(error.message || ''))) {
                        duelReconcileRpcUnavailable = true;
                        return null;
                    }
                    throw error;
                }
                if (data && (Number(data.expired_non_pool) > 0 || Number(data.expired_pool) > 0)) {
                    void refreshWalletFromServer().catch(() => {});
                }
                return data || null;
            } catch (error) {
                console.warn('Could not reconcile expired duels:', error);
                return null;
            }
        }

        function updatePoolTurnCountdowns() {
            const countdowns = document.querySelectorAll('[data-pool-turn-deadline], [data-duel-deadline]');
            if (!countdowns.length) {
                clearInterval(poolTurnCountdownInterval);
                poolTurnCountdownInterval = null;
                return;
            }
            const now = Date.now();
            countdowns.forEach(countdown => {
                const isPoolClock = countdown.hasAttribute('data-pool-turn-deadline');
                const deadline = Number(isPoolClock ? countdown.dataset.poolTurnDeadline : countdown.dataset.duelDeadline);
                if (!Number.isFinite(deadline)) return;
                const remainingSeconds = Math.max(0, Math.ceil((deadline - now) / 1000));
                const minutes = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
                const seconds = String(remainingSeconds % 60).padStart(2, '0');
                const card = countdown.closest('[data-challenge-id]');
                const challengeId = card?.getAttribute('data-challenge-id');
                countdown.textContent = remainingSeconds === 0
                    ? (isPoolClock ? '00:00 · settling…' : '00:00 · settling…')
                    : `${minutes}:${seconds} remaining`;
                countdown.classList.toggle('text-rose-300', remainingSeconds <= 60);
                countdown.classList.toggle('text-amber-300', remainingSeconds > 60 && remainingSeconds <= 300);
                if (remainingSeconds === 0 && challengeId) {
                    const status = card?.querySelector('[data-challenge-status]');
                    if (status) {
                        status.textContent = isPoolClock ? 'TURN EXPIRED' : 'EXPIRED · SETTLING';
                        status.classList.remove('text-emerald-300', 'text-cyan-300', 'animate-pulse', 'border-emerald-300/40', 'bg-emerald-400/15', 'text-emerald-200');
                        status.classList.add('text-rose-300', 'border-rose-400/40', 'bg-rose-500/15');
                    }
                    const lastRefresh = poolTurnExpiryRefreshAt.get(challengeId) || 0;
                    if (now - lastRefresh > 15000) {
                        poolTurnExpiryRefreshAt.set(challengeId, now);
                        setTimeout(() => {
                            void reconcileExpiredDuels(challengeId, true).finally(() => {
                                renderActiveChallenges();
                                const allChallenges = document.getElementById('all-challenges-modal');
                                if (allChallenges && !allChallenges.classList.contains('hidden')) {
                                    renderActiveChallenges('all-active-challenges', true);
                                }
                            });
                        }, 250);
                    }
                } else if (challengeId && poolTurnExpiryRefreshAt.has(challengeId)) {
                    poolTurnExpiryRefreshAt.delete(challengeId);
                }
            });
            if (!poolTurnCountdownInterval) {
                poolTurnCountdownInterval = setInterval(updatePoolTurnCountdowns, 1000);
            }
        }

        function getPoolTurnDeadlineMs(match) {
            if (!match) return null;
            const history = Array.isArray(match.turn_history) ? match.turn_history : [];
            const latestTurn = history[history.length - 1];
            const startedAt = Date.parse(match.turn_started_at || latestTurn?.at || match.created_at || '');
            return Number.isFinite(startedAt) ? startedAt + POOL_TURN_DEADLINE_MS : null;
        }

        function poolGuestToken() {
            return `g:${activeUser?.id || 'guest'}-${Date.now().toString(36)}`;
        }

        // A free-form friendly code ("Take Turns" panel) is never someone's
        // stake challenge: its challenge_id is not a uuid.
        function isStakeChallengeId(value) {
            return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
        }

        // Read Player A's FINISHED run for a challenge: `{score, shots, balls,
        // locked}`. This is the only thing Device B needs from Player A -- the
        // starting ball layout and the score to beat. Nothing here is a turn,
        // a seat or a live board, so B can play its own run uninterrupted.
        async function fetchPoolRun(challengeId) {
            const client = getSupabaseAuthClient();
            if (!client || !challengeId) return null;
            const id = String(challengeId);
            try {
                // Same key fallback as the engine: challenge id first, then code
                // (real rows on this project often carry a NULL `code`).
                let data = null, lastError = null;
                for (const column of ['challenge_id', 'code']) {
                    const { data: found, error } = await client
                        .from('pool_matches')
                        .select('challenge_id,state,status,score,shots')
                        .eq(column, id)
                        .maybeSingle();
                    if (error) { lastError = error; continue; }
                    if (found) { data = found; lastError = null; break; }
                }
                if (lastError) throw lastError;
                const state = (data && data.state) || null;
                if (!state || !Array.isArray(state.balls)) return null;
                const score = Number(data.score ?? state.score ?? 0) || 0;
                return {
                    score: Math.max(0, Math.floor(score)),
                    shots: Math.max(0, Math.floor(Number(data.shots ?? state.shots ?? 0) || 0)),
                    balls: state.balls,
                    // Lowercase on this project, so compare case-insensitively.
                    locked: state.locked === true || String(data.status || '').toUpperCase() === 'COMPLETED'
                };
            } catch (error) {
                console.warn('Could not load the rival pool run:', error);
                return null;
            }
        }

        // Find an OPEN CHALLENGE -- Player A's FINISHED run, nobody in seat 1.
        //
        // A room that is still ACTIVE is a run in progress on someone else's
        // device: joining it would be joining a live board mid-play, which is
        // exactly the hotseat shape this must not have. Only a completed run
        // with an empty second seat is a challenge another player can accept.
        async function claimOpenPoolRoom(client) {
            const freshAfter = new Date(Date.now() - POOL_ROOM_STALE_MINUTES * 60000).toISOString();
            let rooms = [];
            try {
                // Status is stored LOWERCASE on this project ('completed'), and a
                // previous filter on 'COMPLETED' silently matched nothing.
                // PostgREST `in` is case-sensitive, so both casings are listed.
                const { data, error } = await client
                    .from('pool_matches')
                    .select('challenge_id,code,status,turn,state,score,shots,created_at')
                    .in('status', ['completed', 'COMPLETED', 'waiting', 'WAITING'])
                    .gte('created_at', freshAfter)
                    .order('created_at', { ascending: true })
                    .limit(25);
                if (error) throw error;
                rooms = data || [];
            } catch (error) {
                console.warn('Pool auto-match lookup failed:', error);
                return null;
            }

            const me = String(activeUser?.id || '');
            const myName = String(activeUser?.name || 'Player');
            for (const room of rooms) {
                const state = room.state || {};
                const seats = state.seats || {};
                const currentGuest = seats[1];
                // A challenge that has already been accepted is not open: the
                // second seat holds a real player's token, not the placeholder.
                if (currentGuest && currentGuest !== 'Challenger') continue;
                // The seat labels carry the host's display name, written by
                // createAsyncMatch(); a player must never match into their
                // own room. `stake_challenges.user_id` (the creator) is the
                // authoritative owner when it is a real stake challenge.
                if (seats[0] === myName) continue;
                // Only a FINISHED run is a challenge: a live one is someone
                // still playing on their own device.
                const status = String(room.status || '').toUpperCase();
                if (status !== 'COMPLETED' && !(state.locked === true)) continue;
                if (isStakeChallengeId(room.challenge_id)) {
                    try {
                        const { data: owner } = await client
                            .from('stake_challenges')
                            .select('user_id')
                            .eq('id', room.challenge_id)
                            .maybeSingle();
                        if (owner && String(owner.user_id) === me) continue;
                    } catch (error) { /* unreadable owner: allow the claim */ }
                }
                // No seat is taken: joining is a claim of the OPEN CHALLENGE,
                // not a place in a shared room. Player A's row is never moved
                // into a two-seat match -- B plays on B's own device and only
                // the final scores are compared.
                const guestToken = poolGuestToken();
                const nextState = Object.assign({}, state, {
                    seats: Object.assign({}, seats, { 0: seats[0] || 'Host', 1: guestToken })
                });
                const claimed = await claimPoolSeat(client, room, nextState);
                if (!claimed) continue;   // someone else took it first
                // Player A's run travels with the claim: the stored score is the
                // target and the stored ball layout is the table Player B starts
                // on. Neither is a turn or a live seat -- B plays its own run.
                return {
                    matchId: String(room.code), challengeId: String(room.challenge_id),
                    seat: 1, guestToken,
                    opponentName: seats[0] || 'Challenger',
                    run: {
                        score: Math.max(0, Math.floor(Number(room.score ?? state.score ?? 0) || 0)),
                        shots: Math.max(0, Math.floor(Number(room.shots ?? state.shots ?? 0) || 0)),
                        balls: Array.isArray(state.balls) ? state.balls : null,
                        locked: true
                    }
                };
            }
            return null;
        }

        // If a network error makes the conditional update unusable, fall back
        // to an unconditional one -- but never treat a zero-row result as a win.
        async function claimPoolSeat(client, room, nextState) {
            try {
                const { error } = await client
                    .from('pool_matches')
                    .update({ state: nextState, status: 'ACTIVE' })
                    // Re-assert the room is still the free one we read; a losing
                    // racer matches zero rows instead of stealing the seat.
                    .eq('challenge_id', room.challenge_id)
                    .eq('status', room.status)
                    .eq('code', room.code);
                if (error) throw error;
                return true;
            } catch (error) {
                console.warn('Conditional pool seat claim failed, retrying:', error);
            }
            try {
                const { error } = await client
                    .from('pool_matches')
                    .update({ state: nextState, status: 'ACTIVE' })
                    .eq('challenge_id', room.challenge_id);
                if (error) throw error;
                return true;
            } catch (retryError) {
                console.warn('Pool room claim failed:', retryError);
                return false;
            }
        }

        function showPoolLobbyStatus(title, sub, challengeId = null) {
            document.getElementById('game-arena-modal')?.classList.add('hidden');
            poolStatusChallengeId = challengeId ? String(challengeId) : null;
            document.getElementById('matchmaking-modal')?.classList.remove('hidden');
            showSearchBar(false);
            hideOpponentCard();
            setMatchmakingText(title, sub);
            document.getElementById('matchmaking-play-more-btn')?.classList.add('hidden');
            document.getElementById('matchmaking-done-btn')?.classList.remove('hidden');
            document.getElementById('matchmaking-home-btn')?.classList.remove('hidden');
            // This lobby screen only ever reports on a match that already has
            // an opponent or a saved result -- never a live search -- so the
            // refund button is meaningless here. Hidden unconditionally.
            setMatchmakingActionButtons({ cancel: false });
        }

        /* The matchmaking screen shows exactly one sensible set of actions per
         * state:
         *   searching  -> "Go to Home" only. There is nobody to cancel against
         *                 until the match pairs, so offering a refund here was
         *                 both misleading and a dead end.
         *   paired     -> the match exists and can still be refunded.
         *   result     -> Back to Lobby / Go to Home.
         * Everything defaults to hidden, so a state that forgets to opt in is
         * never left showing a button it should not.
         */
        function setMatchmakingActionButtons({ cancel = false } = {}) {
            const cancelBtn = document.getElementById('matchmaking-cancel-btn');
            if (cancelBtn) cancelBtn.classList.toggle('hidden', !cancel);
            // The standalone "Check Game Status" button was removed from this
            // screen entirely; it only ever made sense on the 8-Ball lobby
            // status card, which has its own check affordance.
            const checkBtn = document.getElementById('matchmaking-check-pool-btn');
            if (checkBtn) checkBtn.classList.add('hidden');
        }

        // "Check Game Status" is a deliberate request for the LIVE row, not for
        // whatever this page last saw. It bypasses every cache (PostgREST's
        // HTTP cache, the browser's, and the in-flight dedupe in the Supabase
        // client) and re-reads pool_matches from the server, then drives the UI
        // from that answer: it is my turn -> arena; their turn -> waiting; the
        // rack finished -> the result.
        //
        // The old path went straight through openPoolMatchmaking(), which reads
        // with the normal cacheable client. On a phone with a warm HTTP cache
        // that returned the pre-hand-off row, so the player kept seeing
        // "Waiting for <rival>" while their turn was actually live.
        function checkPoolGameStatusFromLobby() {
            const challengeId = poolStatusChallengeId;
            if (!challengeId) {
                setStakeErr('No saved 8-Ball match to check yet. Start or join a match first.');
                return;
            }
            const btn = document.getElementById('matchmaking-check-pool-btn');
            if (btn && btn.disabled) return;
            if (btn) {
                btn.disabled = true;
                btn.textContent = 'Checking…';
            }
            document.getElementById('matchmaking-modal')?.classList.remove('hidden');
            showPoolLobbyStatus('Checking match status…', 'Reading your live 8-Ball turn from the server…', challengeId);
            const restore = () => {
                const button = document.getElementById('matchmaking-check-pool-btn');
                if (button) {
                    button.disabled = false;
                    button.textContent = 'Check Game Status';
                    button.classList.toggle('hidden', !poolStatusChallengeId);
                }
            };
            void checkPoolStatusNow(challengeId)
                .catch(error => {
                    console.error('Could not check the pool match status:', error);
                    showPoolLobbyStatus(
                        'Pool match unavailable',
                        error?.message || 'Could not reach the server. Tap Check Game Status to retry.',
                        challengeId
                    );
                })
                .finally(restore);
        }

        // A pool_matches read that cannot be served from any cache.
        async function fetchPoolMatchFresh(client, challengeId) {
            const { data, error } = await client
                .from('pool_matches')
                .select('*')
                .or(`player_a_challenge_id.eq.${challengeId},player_b_challenge_id.eq.${challengeId}`)
                .order('created_at', { ascending: false })
                .limit(1)
                .setHeader('Cache-Control', 'no-cache');
            if (error) throw error;
            return (data && data[0]) || null;
        }

        // Same live read, by the SHARED match id (what the turn notifications
        // carry), used by the banner countdown.
        async function fetchPoolMatchBySharedId(client, matchId) {
            const { data, error } = await client
                .from('pool_matches')
                .select('*')
                .eq('challenge_id', String(matchId))
                .maybeSingle()
                .setHeader('Cache-Control', 'no-cache');
            if (error) throw error;
            return data || null;
        }

        // My seat in a pool_matches row, or -1 when this player is not in it.
        function poolRowSeatForMe(row, myId = String(activeUser?.id || '')) {
            if (!row) return -1;
            if (String(row.player_a_id) === myId) return 0;
            if (String(row.player_b_id) === myId) return 1;
            return -1;
        }

        function poolRowIsFinished(row) {
            const status = String(row?.status || '').toLowerCase();
            return status === 'completed'
                || (row?.pending_winner_seat != null && !!row?.player_b_id);
        }

        function poolRowIsActive(row) {
            return String(row?.status || '').toLowerCase() === 'active';
        }

        async function isPendingPoolChallenge(client, challengeId) {
            if (!client || !challengeId || !activeUser?.id) return false;
            const { data, error } = await client
                .from('stake_challenges')
                .select('id, status, settled_at, refund_amount')
                .eq('id', String(challengeId))
                .eq('user_id', activeUser.id)
                .maybeSingle()
                .setHeader('Cache-Control', 'no-cache');
            if (error) throw error;
            return Boolean(data
                && ['playing', 'queued'].includes(String(data.status || '').toLowerCase())
                && !data.settled_at
                && data.refund_amount == null);
        }

        async function keepCurrentPoolTurnNotifications(rows) {
            const notifications = Array.isArray(rows) ? rows : [];
            const turnRows = notifications.filter(isPoolTurnNotification);
            if (!turnRows.length) return notifications;

            const challengeIds = [...new Set(turnRows.map(row => String(row.challenge_id || '')).filter(Boolean))];
            if (!challengeIds.length) return notifications.filter(row => !isPoolTurnNotification(row));

            const client = getSupabaseAuthClient();
            if (!client) return notifications.filter(row => !isPoolTurnNotification(row));
            const [seatARows, seatBRows] = await Promise.all([
                client.from('pool_matches')
                    .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,turn_number,status,pending_winner_seat')
                    .in('player_a_challenge_id', challengeIds)
                    .setHeader('Cache-Control', 'no-cache'),
                client.from('pool_matches')
                    .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,turn_number,status,pending_winner_seat')
                    .in('player_b_challenge_id', challengeIds)
                    .setHeader('Cache-Control', 'no-cache')
            ]);
            if (seatARows.error) throw seatARows.error;
            if (seatBRows.error) throw seatBRows.error;

            const matchesByChallenge = new Map();
            [...(seatARows.data || []), ...(seatBRows.data || [])].forEach(match => {
                if (match.player_a_challenge_id) matchesByChallenge.set(String(match.player_a_challenge_id), match);
                if (match.player_b_challenge_id) matchesByChallenge.set(String(match.player_b_challenge_id), match);
            });

            const validMatches = turnRows.map(notification => {
                const challengeId = String(notification.challenge_id || '');
                const match = matchesByChallenge.get(challengeId);
                if (!match || !match.player_b_id || poolRowIsFinished(match) || !poolRowIsActive(match)) return null;
                const seat = poolRowSeatForMe(match);
                const ownChallengeId = seat === 0
                    ? match.player_a_challenge_id
                    : seat === 1 ? match.player_b_challenge_id : null;
                if (String(ownChallengeId || '') !== challengeId || Number(match.current_turn) !== seat) return null;
                return {
                    challengeId,
                    notification: {
                        ...notification,
                        match_id: String(match.challenge_id),
                        turn_number: match.turn_number ?? match.turn
                    }
                };
            }).filter(Boolean);
            const candidateIds = [...new Set(validMatches.map(item => item.challengeId))];
            const { data: challenges, error: challengeError } = candidateIds.length
                ? await client.from('stake_challenges')
                    .select('id, status, settled_at, refund_amount')
                    .eq('user_id', activeUser.id)
                    .in('id', candidateIds)
                    .setHeader('Cache-Control', 'no-cache')
                : { data: [], error: null };
            if (challengeError) throw challengeError;
            const pendingChallengeIds = new Set((challenges || [])
                .filter(challenge => ['playing', 'queued'].includes(String(challenge.status || '').toLowerCase())
                    && !challenge.settled_at && challenge.refund_amount == null)
                .map(challenge => String(challenge.id)));
            const currentTurnByChallenge = new Map(validMatches
                .filter(item => pendingChallengeIds.has(item.challengeId))
                .map(item => [item.challengeId, item.notification]));
            return notifications.flatMap(notification => {
                if (!isPoolTurnNotification(notification)) return [notification];
                const current = currentTurnByChallenge.get(String(notification.challenge_id || ''));
                return current ? [current] : [];
            });
        }

        // The user's "Check Game Status" / "Your Turn" click, resolved against
        // a FRESH row. This is the single place that decides what the arena
        // does next, so the banner tap and the lobby button cannot disagree.
        async function checkPoolStatusNow(challengeId) {
            const id = String(challengeId || '');
            if (!id) throw new Error('No saved 8-Ball match to check.');
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id) throw new Error('Sign in to check your 8-Ball match.');
            const row = await fetchPoolMatchFresh(client, id);
            closeAllChallenges();
            if (!row) {
                const reconciled = await reconcileExpiredDuels(id, true);
                renderActiveChallenges();
                const ch = reconciled?.challenge;
                if (ch && isSettledDuelChallenge(ch)) {
                    const outcome = getDuelChallengeOutcome(ch);
                    const summary = getDuelFinancialSummary(ch, outcome);
                    showPoolLobbyStatus(
                        outcome === 'WON' ? 'WIN · Match Complete' : outcome === 'LOST' ? 'LOSS · Match Complete' : 'DRAW · Match Expired',
                        summary || 'This 8-Ball match has finished. Your challenges list has been refreshed.',
                        id
                    );
                    return { row: null, seat: -1, myTurn: false, finished: true };
                }
                showPoolLobbyStatus(
                    'Match Expired or Settled',
                    'This 8-Ball match is no longer active. Your challenges list has been refreshed.',
                    id
                );
                return null;
            }
            const seat = poolRowSeatForMe(row);
            const myChallengeId = seat === 1 ? row.player_b_challenge_id : row.player_a_challenge_id;
            const opponentJoined = !!row.player_b_id;
            const myTurn = seat >= 0 && Number(row.current_turn) === seat;
            if (poolRowIsFinished(row)) {
                // The rack is decided: refresh the lobby card and stop offering
                // a turn that no longer exists.
                showPoolLobbyStatus(
                    'Match complete',
                    row.winner_id && String(row.winner_id) === String(activeUser.id)
                        ? 'You won this 8-Ball match. The result is on My Games.'
                        : 'This 8-Ball match has finished. The result is on My Games.',
                    myChallengeId ? String(myChallengeId) : id
                );
                renderActiveChallenges();
                return { row, seat, myTurn: false, finished: true };
            }
            if (!opponentJoined) {
                showPoolLobbyStatus(
                    'Result Waiting for Rival',
                    'Your 8-ball result is saved. The match will settle when a rival accepts the challenge.',
                    myChallengeId ? String(myChallengeId) : id
                );
                return { row, seat, myTurn, finished: false };
            }
            const turnDeadline = getPoolTurnDeadlineMs(row);
            const turnExpired = turnDeadline != null && turnDeadline <= Date.now();
            if (turnExpired) {
                const reconciled = await reconcileExpiredDuels(myChallengeId ? String(myChallengeId) : id, true);
                const settledCh = reconciled?.challenge;
                if (settledCh && isSettledDuelChallenge(settledCh)) {
                    const outcome = getDuelChallengeOutcome(settledCh, { winner_id: reconciled.pool_winner_id });
                    const summary = getDuelFinancialSummary(settledCh, outcome);
                    showPoolLobbyStatus(
                        outcome === 'WON' ? 'WIN · Won on Time' : outcome === 'LOST' ? 'LOSS · Lost on Time' : 'DRAW · Match Settled',
                        summary || 'The 30-minute turn timer expired and this match has been settled.',
                        myChallengeId ? String(myChallengeId) : id
                    );
                    renderActiveChallenges();
                    return { row, seat, myTurn: false, finished: true, expired: true };
                }
                const opponentId = seat === 0 ? row.player_b_id : row.player_a_id;
                const profile = await fetchOpponentProfile(opponentId).catch(() => ({ name: 'Opponent' }));
                const oppLabel = profile.name === 'Opponent' ? 'your opponent' : profile.name;
                showPoolLobbyStatus(
                    myTurn ? 'Turn Expired · Settling' : 'Opponent Turn Expired · Settling',
                    myTurn
                        ? 'Your 30-minute turn timer reached 00:00. Settlement is processing — refresh shortly to view the final result.'
                        : `${oppLabel}'s 30-minute turn timer reached 00:00. Settlement is processing — refresh shortly to view the final result.`,
                    myChallengeId ? String(myChallengeId) : id
                );
                renderActiveChallenges();
                return { row, seat, myTurn: false, finished: false, expired: true };
            }
            if (!myTurn) {
                const opponentId = seat === 0 ? row.player_b_id : row.player_a_id;
                // A failed profile read must not turn this into a dead click:
                // the "waiting" card is shown either way.
                const profile = await fetchOpponentProfile(opponentId).catch(() => ({ name: 'Opponent' }));
                showPoolLobbyStatus(
                    `Waiting for ${profile.name === 'Opponent' ? 'your rival' : profile.name}`,
                    'Your pool table is saved. You will be notified the moment your next turn is ready.',
                    myChallengeId ? String(myChallengeId) : id
                );
                return { row, seat, myTurn: false, finished: false };
            }
            // It is my turn RIGHT NOW. Launch immediately -- no second read, no
            // waiting screen, no banner tap.
            await launchPoolTurnFromRow(row, seat, myChallengeId);
            return { row, seat, myTurn: true, finished: false };
        }

        // Open the shared table for this player's seat, driven by a row we just
        // read fresh. Kept separate from openPoolMatchmaking() so a status
        // check never falls through to "start a new challenge".
        async function launchPoolTurnFromRow(row, seat, myChallengeId) {
            const challengeId = String(myChallengeId || (seat === 1 ? row.player_b_challenge_id : row.player_a_challenge_id));
            const opponentId = seat === 0 ? row.player_b_id : row.player_a_id;
            activeStakeChallenge = {
                id: challengeId,
                sharedMatchId: String(row.challenge_id),
                myChallengeId: challengeId,
                gameId: POOL_MATCH_GAME,
                gameTitle: '8-Ball Pool',
                status: 'matched',
                opponentName: 'Opponent',
                opponentId: opponentId || null,
                opponentScoreWaiting: seat === 1
            };
            selectedGameId = POOL_MATCH_GAME;
            selectedGameTitle = '8-Ball Pool';
            poolStatusChallengeId = challengeId;
            closeMatchmakingModal();
            launchGameModule('stake');
            void fetchOpponentProfile(opponentId).then(profile => {
                if (activeStakeChallenge?.id === challengeId) {
                    activeStakeChallenge.opponentName = profile.name || 'Opponent';
                }
            }).catch(error => console.warn('Could not load the pool opponent name:', error));
        }

        async function openPoolMatchmaking(challengeId = null) {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id) {
                // Nobody to match with and nobody to bank a score for: a plain
                // practice rack is the honest option, not a waiting room.
                launchGameModule('free');
                return;
            }

            // A match this player already owns: resolve it against a FRESH row
            // so a warm HTTP cache can never keep the player on a stale
            // "waiting" state when their turn has already begun.
            if (challengeId) {
                const resolved = await checkPoolStatusNow(challengeId);
                if (resolved) return;
                showPoolLobbyStatus(
                    'Pool match unavailable',
                    'This match could not be found. Refresh My Games or check your connection.',
                    challengeId
                );
                return;
            }

            let turnMatch;
            try {
                turnMatch = await findPoolTurnMatch(client, challengeId);
            } catch (error) {
                console.error('Could not check for a saved pool turn:', error);
                setStakeErr(error?.message || 'Could not load your saved pool match.');
                return;
            }
            if (turnMatch) {
                if (!turnMatch.opponentJoined && turnMatch.status === 'waiting') {
                    showPoolLobbyStatus('Result Waiting for Rival', 'Your 8-ball result is saved. The match will settle when a rival accepts the challenge.', turnMatch.myChallengeId);
                    return;
                }
                if (!turnMatch.myTurn) {
                    showPoolLobbyStatus(
                        turnMatch.opponentJoined ? `Waiting for ${turnMatch.opponentName}` : 'Searching for Opponent',
                        turnMatch.opponentJoined
                            ? 'Your pool table is saved. You will be notified when your next turn is ready.'
                            : 'Your turn is saved. Keep playing later or check back from My Games.',
                        turnMatch.myChallengeId
                    );
                    return;
                }
                activeStakeChallenge = {
                    id: turnMatch.myChallengeId,
                    sharedMatchId: turnMatch.challengeId,
                    myChallengeId: turnMatch.myChallengeId,
                    gameId: POOL_MATCH_GAME,
                    gameTitle: '8-Ball Pool',
                    status: 'matched',
                    opponentName: turnMatch.opponentName,
                    opponentScoreWaiting: turnMatch.seat === 1
                };
                selectedGameId = POOL_MATCH_GAME;
                selectedGameTitle = '8-Ball Pool';
                launchGameModule('stake');
                return;
            }
            if (challengeId) {
                showPoolLobbyStatus(
                    'Pool match unavailable',
                    'This match could not be found. Refresh My Games or check your connection.',
                    challengeId
                );
                return;
            }

            const stake = STAKE_PRESETS.includes(Number(selectedStakeAmount))
                ? Number(selectedStakeAmount)
                : MIN_STAKE;
            let openChallenge;
            try {
                openChallenge = await findOpenPoolTurnChallenge(client, stake);
            } catch (error) {
                console.error('Could not search for an open saved pool challenge:', error);
                setStakeErr(error?.message || 'Could not search open 8-Ball challenges.');
                return;
            }
            if (openChallenge) {
                try {
                    await acceptStakeChallenge(openChallenge.id, POOL_MATCH_GAME, openChallenge.stake);
                } catch (error) {
                    console.error('Could not accept the saved pool challenge:', error);
                    setStakeErr(error?.message || 'Could not join the open 8-Ball match.');
                }
                return;
            }

            async function findPoolTurnMatch(client, challengeId = null) {
                const me = String(activeUser?.id || '');
                if (!me) return null;
                // Only columns that exist on pool_matches are selected (the
                // table has no updated_at). `select('*')` keeps this working
                // even when an environment is missing one of the optional
                // turn columns.
                let query = client
                    .from('pool_matches')
                    .select('*')
                    .in('status', ['active', 'ACTIVE', 'searching', 'SEARCHING', 'waiting', 'WAITING']);
                query = challengeId
                    ? query.or(`player_a_challenge_id.eq.${challengeId},player_b_challenge_id.eq.${challengeId}`)
                    : query.or(`player_a_id.eq.${me},player_b_id.eq.${me}`);
                const { data, error } = await query
                    .order('created_at', { ascending: false })
                    .limit(25);
                if (error) {
                    throw error;
                }
                const matches = (data || []).map(row => {
                    const seat = String(row.player_a_id) === me ? 0 : (String(row.player_b_id) === me ? 1 : 0);
                    return { row, seat, status: String(row.status).toLowerCase(), opponentJoined: !!row.player_b_id, myTurn: Number(row.current_turn) === seat };
                });
                const match = matches.find(item => item.opponentJoined && item.myTurn) || matches[0];
                if (!match) return null;
                const { row, seat, status, opponentJoined, myTurn } = match;
                const myChallengeId = seat === 0 ? row.player_a_challenge_id : row.player_b_challenge_id;
                if (!myChallengeId) throw new Error('Pool turn data is incomplete. Apply the latest Supabase migration, then reload.');
                const opponentId = seat === 0 ? row.player_b_id : row.player_a_id;
                const opponentProfile = opponentJoined ? await fetchOpponentProfile(opponentId) : null;
                return {
                    challengeId: String(row.challenge_id),
                    myChallengeId: String(myChallengeId),
                    seat,
                    myTurn,
                    status,
                    opponentJoined,
                    opponentName: opponentProfile?.name || 'Opponent'
                };
            }

            // Open a stake challenge and let the host play immediately, even
            // before a rival accepts. Turns then alternate on the saved table.
            try { await startPoolSoloRun(); }
            catch (error) {
                console.warn('Could not open a pool challenge:', error);
                // The server is unreachable: a private rack still beats a dead
                // waiting screen, even though there is no score to bank.
                selectedGameId = POOL_MATCH_GAME;
                selectedGameTitle = '8-Ball Pool';
                try { launchGameModule('free'); } catch (e) {}
            }
        }

        async function findOpenPoolTurnChallenge(client, stake) {
            const me = String(activeUser?.id || '');
            const { data: challenges, error: challengeError } = await client
                .from('stake_challenges')
                .select('id, stake, created_at')
                .eq('game_id', POOL_MATCH_GAME)
                .eq('stake', stake)
                .eq('status', 'queued')
                .is('opponent_id', null)
                .is('settled_at', null)
                .is('refund_amount', null)
                .neq('user_id', me)
                .order('created_at', { ascending: true })
                .limit(25);
            if (challengeError) throw challengeError;
            if (!challenges?.length) return null;

            const { data: rooms, error: roomError } = await client
                .from('pool_matches')
                .select('challenge_id, current_turn, status, pending_winner_seat')
                .in('challenge_id', challenges.map(challenge => String(challenge.id)))
                .in('status', ['active', 'ACTIVE', 'searching', 'SEARCHING', 'waiting', 'WAITING'])
                .is('player_b_id', null)
                .order('created_at', { ascending: true })
                .limit(25);
            if (roomError) throw roomError;

            const savedRooms = new Map((rooms || [])
                .filter(room => Number(room.current_turn) === 1
                    || (String(room.status).toLowerCase() === 'waiting' && room.pending_winner_seat != null))
                .map(room => [String(room.challenge_id), room]));
            const challenge = challenges.find(item => savedRooms.has(String(item.id)));
            return challenge ? { id: String(challenge.id), stake: Number(challenge.stake) } : null;
        }

        // Open this player's stake challenge and start the shared table at once.
        //
        // This is startStakeChallenge() without the matchmaking search: the
        // 5-10 second "Searching for Opponent" modal is a waiting screen by
        // another name, so the player is sent into the arena immediately.
        async function startPoolSoloRun() {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser.id) {
                launchGameModule('free');
                return;
            }
            const stake = STAKE_PRESETS.includes(selectedStakeAmount) ? selectedStakeAmount : MIN_STAKE;
            const storageKey = `oddzone-pending-stake-open:${activeUser.id}`;
            const request = getOrCreateStakeOpenRequest(storageKey, POOL_MATCH_GAME, stake);
            const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc('open_duel_once', {
                p_game_id: POOL_MATCH_GAME,
                p_stake: stake,
                p_request_id: request.requestId
            }));
            if (error) throw error;
            const balance = Number(data?.balance);
            const serverPayout = Number(data?.payout);
            if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(serverPayout)) {
                throw new Error('The server did not return a complete stake confirmation.');
            }

            localStorage.removeItem(storageKey);
            await refreshWalletFromServer();

            selectedGameId = POOL_MATCH_GAME;
            selectedGameTitle = '8-Ball Pool';
            selectStakeAmount(stake);
            // `wasSolo` is what finishTimedMatch() reads to report the score as
            // banked rather than searching for a partner.
            activeStakeChallenge = {
                id: data.challenge_id,
                gameId: POOL_MATCH_GAME,
                gameTitle: '8-Ball Pool',
                stake,
                payout: serverPayout,
                status: 'playing',
                opponentId: data.opponent_id || null,
                creatorId: activeUser.id,
                wasSolo: true
            };
            closeMatchmakingModal();
            launchGameModule('stake');
        }

        // The 5-10 second window closed with nobody waiting: play solo.
        async function onDuelSearchExpired(search) {
            if (!search || search.resolved || activeDuelSearch !== search) return;
            search.resolved = true;
            activeDuelSearch = null;
            setSearchProgress(1);

            const challenge = activeStakeChallenge;
            if (!challenge || challenge.id !== search.challengeId) return;

            // finishTimedMatch() reads this so the post-game copy tells the
            // player their score is banked for a later match rather than
            // claiming someone is still searching for them.
            challenge.wasSolo = true;
            challenge.status = 'solo';

            setMatchmakingText('No Opponent Found', 'Dropping you into a solo run...');
            const subEl = document.getElementById('matchmaking-status-sub');
            if (subEl) subEl.textContent = 'Your score is saved and will be matched against a later opponent.';

            try {
                const client = getSupabaseAuthClient();
                const { data, error } = await client.rpc('begin_solo_play', { p_challenge_id: challenge.id });
                if (error) throw error;
                if (data?.paired) {
                    onDuelOpponentFound(data, challenge);
                    return;
                }
            } catch (e) {
                console.warn('begin_solo_play failed:', e);
                setMatchmakingText(
                    'Starting your solo run',
                    'The lobby could not update just now. Your score will still be submitted to the server at the end of the run.'
                );
            }

            const token = activeStakeChallenge;
            setTimeout(() => {
                // Same stale-timer guard as onDuelOpponentFound(): if the player
                // cancelled or started something else during these 800ms, this
                // must not close that screen.
                if (activeStakeChallenge !== token) return;
                closeMatchmakingModal();
                launchGameModule('stake');
            }, 800);
        }

        // A player who was ALREADY waiting (their row was 'queued' with a
        // banked score) gets paired by someone else arriving in the search
        // window. They never ran a search themselves, so beginDuelSearch() and
        // its timer are not involved -- but they still need to be told, and the
        // game they are in must not be torn down mid-run.
        function showOpponentFoundNotice(row) {
            const challenge = activeStakeChallenge;
            if (challenge) {
                challenge.opponentId = row.opponent_id || null;
                challenge.opponentName = row.opponent_name || 'Opponent';
            }
            // Surface it in the arena without interrupting play. The resul
            // card is reserved for a settled duel; this is just the pairing.
            if (typeof addInAppNotification === 'function') {
                addInAppNotification(
                    'Opponent found!',
                    (row.opponent_name || 'An opponent') + ' accepted your challenge. Play on - the winner is decided when you finish.',
                    'info'
                );
            }
        }

        // Look up an opponent's display name and avatar.
        //
        // public_profiles, NOT profiles. profiles has an owner-only read policy
        // for a reason -- it also holds wallet balances and email.
        // fields, so a cross-player read of it would be a data leak.
        // public_profiles carries exactly username + avatar_url and is the one
        // table that is world-readable on purpose.
        async function fetchOpponentProfile(opponentId) {
            const fallback = { name: 'Opponent', avatar: '' };
            if (!opponentId) return fallback;
            const client = getSupabaseAuthClient();
            if (!client) return fallback;
            try {
                const { data, error } = await client
                    .from('public_profiles')
                    .select('username, avatar_url')
                    .eq('user_id', opponentId)
                    .maybeSingle();
                if (error || !data) return fallback;
                return {
                    name: data.username || fallback.name,
                    avatar: data.avatar_url || ''
                };
            } catch (e) {
                return fallback;
            }
        }

        // A duel I took part in has resolved. Show the result card.
        async function showSettledDuelResult(row) {
            if (!row?.id || settledDuelResultsShown.has(row.id)
                || settledDuelResultsInProgress.has(row.id)) return;
            settledDuelResultsInProgress.add(row.id);
            try {
                const opponentRow = row.opponent_id
                    ? await getSettledOpponentChallenge(row)
                    : null;
                if (row.opponent_id && !opponentRow && row.opponent_score == null) {
                    throw new Error('The opponent’s final score is not available yet. Reopen this challenge in a moment.');
                }
                const myScore = Number(row.score);
                const oppScore = Number(row.opponent_score ?? opponentRow?.score);
                if (!Number.isSafeInteger(myScore) || myScore < 0
                    || !Number.isSafeInteger(oppScore) || oppScore < 0) {
                    throw new Error('The final scores could not be verified.');
                }

                // The opponent snapshot is written at match time, so the card
                // still renders if the profile has since changed.
                let oppName = row.opponent_name;
                let oppAvatar = row.opponent_avatar || '';
                if (!oppName || !oppAvatar) {
                    const profile = await fetchOpponentProfile(row.opponent_id);
                    oppName = oppName || profile.name;
                    oppAvatar = oppAvatar || profile.avatar;
                }

                showMatchResultModal({
                    gameId: row.game_id,
                    stake: row.stake,
                    payout: row.payout,
                    myScore,
                    oppScore,
                    oppName,
                    oppAvatar,
                    winnerId: row.winner_id
                });
                settledDuelResultsShown.add(row.id);

                // The server moved the money, so the local balance is now a
                // guess. Refresh it after showing the authoritative result.
                await refreshWalletFromServer();
                renderActiveChallenges();
            } finally {
                settledDuelResultsInProgress.delete(row.id);
            }
        }

        // ── Realtime: QUEUED -> MATCHED -> PLAYING -> WON/LOST/TIE ───────────
        // Only one channel is ever opened. It is held in duelChannel rather
        // than re-subscribed, so a second call cannot stack duplicate listeners
        // that each render their own result card.
        function subscribeDuelRealtime() {
            const client = getSupabaseAuthClient();
            if (!client || typeof client.channel !== 'function') return;
            if (duelChannel) return;

            duelChannel = client
                .channel('oddzone:duel')
                .on(
                    'postgres_changes',
                    { event: '*', schema: 'public', table: 'stake_challenges' },
                    payload => handleDuelRowUpdate(payload.new || {})
                )
                .subscribe(status => {
                    if (status === 'SUBSCRIBED') console.log('duel realtime: subscribed');
                    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                        console.warn('duel realtime:', status);
                    }
                });
        }

        async function handleDuelRowUpdate(row) {
            if (!row || !activeUser || !activeUser.id) return;
            const me = activeUser.id;
            const isMine = row.user_id === me;
            if (!isMine && row.opponent_id !== me) {
                if (['queued', 'cancelled'].includes(row.status)
                    && typeof loadPendingBets === 'function') {
                    loadPendingBets();
                }
                return;
            }

            if (isMine && row.opponent_id && !row.settled_at
                && typeof addInAppNotification === 'function') {
                addInAppNotification(
                    'Your challenge was accepted',
                    'Your opponent accepted your challenge. Open the challenge and play your match.',
                    'info',
                    `duel-accepted-${row.id}`,
                    `duel_accepted:${row.id}`,
                    row.id
                );
            }
            if (!isMine && row.opponent_id === me && row.score_submitted_at
                && !row.settled_at && typeof addInAppNotification === 'function') {
                addInAppNotification(
                    'Your opponent has played',
                    'Your opponent submitted a score. Play within 30 minutes or you will forfeit the challenge.',
                    'warning',
                    `duel-opponent-played-${row.id}`,
                    `opponent_played:${row.id}`
                );
            }

            // I was searching and my row has just been PAIRED.
            //
            // The signal is opponent_id being set, NOT status. Pairing
            // deliberately leaves both rows on 'queued' -- settle_duel() opens
            // with "if status='matched' then raise 'already settled'", so
            // flipping the status here would close the payout path before
            // either player had finished their game.
            if (isMine && row.opponent_id && activeDuelSearch && !activeDuelSearch.resolved) {
                onDuelOpponentFound({
                    opponent_id: row.opponent_id,
                    opponent_name: row.opponent_name,
                    opponent_avatar: row.opponent_avatar
                }, activeStakeChallenge);
                return;
            }

            // The player who was ALREADY waiting gets paired by someone else
            // arriving. They were not searching, so activeDuelSearch is null
            // and the branch above cannot fire -- but they still need to know.
            if (!isMine && row.opponent_id === me
                && row.status !== 'matched' && row.status !== 'cancelled'
                && typeof showOpponentFoundNotice === 'function') {
                const opponentProfile = await fetchOpponentProfile(row.user_id);
                const pairedChallenge = {
                    ...row,
                    opponent_id: row.user_id,
                    opponent_name: opponentProfile.name,
                    opponent_avatar: opponentProfile.avatar
                };
                const pending = activeStakeChallenge;
                if (activeDuelSearch && pending
                    && pending.gameId === row.game_id
                    && Number(pending.stake) === Number(row.stake)) {
                    onDuelOpponentFound(pairedChallenge, pending);
                } else {
                    showOpponentFoundNotice(pairedChallenge);
                }
                return;
            }

            if (row.status === 'matched') {
                // The opponent finished while I was waiting on a deferred (solo)
                // duel, so this push resolves it.
                //
                // The test is same game + same stake + they are my opponent --
                // NOT "is this row my challenge". The two rows always have
                // DIFFERENT ids (each player owns one), so comparing my
                // challenge id against row.user_id could never be true and the
                // deferred duel silently never resolved.
                const pending = activeStakeChallenge;
                const isMyOpponent = row.opponent_id === me;
                if (isMine && row.settled_at) {
                    if (pending?.id === row.id) activeStakeChallenge = null;
                    try {
                        await showSettledDuelResult(row);
                    } catch (error) {
                        console.warn('Could not show the settled duel result yet:', error);
                        addInAppNotification(
                            'Match settled',
                            error?.message || 'Your result is settled. Reopen the challenge to load the full scorecard.',
                            'warning',
                            `duel-result-error-${row.id}`,
                            `duel_result_error:${row.id}`,
                            row.id
                        );
                    }
                    renderActiveChallenges();
                    return;
                }
                if (pending && !isMine && isMyOpponent
                    && pending.gameId === row.game_id
                    && Number(pending.stake) === Number(row.stake)) {
                    const myRow = await getMyChallengeRow(pending.id);
                    if (!myRow) {
                        console.warn('Could not load my settled challenge row:', pending.id);
                        return;
                    }
                    activeStakeChallenge = null;
                    await showSettledDuelResult(myRow);
                    return;
                }
                await refreshWalletFromServer();
                renderActiveChallenges();
                return;
            }

            // Board updates for everyone else (a new queued challenge arrives).
            if (typeof loadPendingBets === 'function') loadPendingBets();
            renderActiveChallenges();
        }

        // Re-read my own challenge row so the result card shows the authoritative
        // score and payout rather than whatever the local object remembers.
        async function getMyChallengeRow(challengeId) {
            const client = getSupabaseAuthClient();
            if (!client || !challengeId) return null;
            try {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('*')
                    .eq('id', challengeId)
                    .maybeSingle();
                if (error) return null;
                return data || null;
            } catch (e) {
                return null;
            }
        }

        async function getSettledOpponentChallenge(challenge) {
            const client = getSupabaseAuthClient();
            if (!client || !challenge?.opponent_id || !challenge?.user_id || !challenge?.settled_at) {
                return null;
            }

            const { data, error } = await client
                .from('stake_challenges')
                .select('id, user_id, opponent_id, game_id, stake, score, status, settled_at')
                .eq('user_id', challenge.opponent_id)
                .eq('opponent_id', challenge.user_id)
                .eq('game_id', challenge.game_id)
                .eq('stake', challenge.stake)
                .eq('status', 'matched')
                .eq('settled_at', challenge.settled_at)
                .order('created_at', { ascending: false })
                .order('id', { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw error;
            return data || null;
        }

        function openAllChallenges() {
            const modal = document.getElementById('all-challenges-modal');
            if (!modal) return;
            setActiveChallengeStatus('');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            renderActiveChallenges('all-active-challenges', true);
        }

        function setActiveChallengeStatus(message) {
            const status = document.getElementById('all-challenges-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('hidden', !message);
        }

        function showActiveChallengeError(message) {
            openAllChallenges();
            setActiveChallengeStatus(message);
        }

        function closeAllChallenges() {
            const modal = document.getElementById('all-challenges-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }

        function isSettledDuelChallenge(challenge) {
            const status = String(challenge?.status || '').toLowerCase();
            return !!challenge?.settled_at
                || challenge?.refund_amount != null
                || ['matched', 'completed', 'settled', 'tied', 'expired', 'forfeited', 'won_by_forfeit', 'lost_by_forfeit'].includes(status);
        }

        function getDuelChallengeOutcome(challenge, poolMatch = null) {
            if (!isSettledDuelChallenge(challenge)) return null;
            const winnerId = challenge.winner_id || poolMatch?.winner_id;
            if (!winnerId) return 'DRAW';
            return String(winnerId) === String(activeUser?.id) ? 'WON' : 'LOST';
        }

        function getDuelFinancialSummary(challenge, outcome) {
            const stake = Math.max(0, Number(challenge?.stake) || 0);
            const payoutValue = Number(challenge?.payout);
            const payout = Number.isFinite(payoutValue) && payoutValue > 0
                ? payoutValue
                : Math.floor(stake * 1.8);
            if (outcome === 'WON') {
                return `Net +₦${Math.max(0, payout - stake).toLocaleString()} · Payout ₦${payout.toLocaleString()}`;
            }
            if (outcome === 'LOST') return `Net -₦${stake.toLocaleString()} · Stake lost`;
            if (outcome === 'DRAW') return `Net ₦0 · ₦${stake.toLocaleString()} stake refunded`;
            return '';
        }

        function formatDuelRemainingTime(milliseconds) {
            const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
            const hours = Math.floor(seconds / 3600);
            const minutes = Math.floor((seconds % 3600) / 60);
            const remainingSeconds = seconds % 60;
            return hours
                ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
                : `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
        }

        function getDuelChallengeTimeLabel(challenge, poolDeadline, isActivePoolTurn, isYourPoolTurn, opponentSubmittedAt) {
            const now = Date.now();
            if (isActivePoolTurn && poolDeadline != null) {
                const remaining = poolDeadline - now;
                return remaining <= 0
                    ? '00:00 · settling…'
                    : `${formatDuelRemainingTime(remaining)} ${isYourPoolTurn ? 'turn' : 'opponent'} remaining`;
            }
            if (challenge?.settled_at || isSettledDuelChallenge(challenge)) {
                return challenge?.refund_amount != null && !challenge?.winner_id
                    ? 'Expired · refunded'
                    : 'Match settled';
            }
            if (challenge?.opponent_id) {
                const duelDeadline = getDuelMatchDeadlineMs(challenge, opponentSubmittedAt);
                if (duelDeadline != null) {
                    const remaining = duelDeadline - now;
                    return remaining <= 0
                        ? '00:00 · settling…'
                        : `${formatDuelRemainingTime(remaining)} remaining`;
                }
                return '30:00 remaining';
            }
            if (challenge?.score_submitted_at) return 'Waiting for an opponent';
            return 'No countdown running';
        }

        function getDuelChallengePriority(challenge, poolMatch, isYourPoolTurn, turnExpired, outcome) {
            if (outcome) return 3;
            const status = String(challenge?.status || '').toLowerCase();
            if (poolMatch) {
                if (String(poolMatch.status || '').toLowerCase() === 'completed'
                    || poolMatch.pending_winner_seat != null
                    || turnExpired
                    || (poolMatch.player_b_id && !isYourPoolTurn)) return 1;
                return poolMatch.player_b_id ? 0 : 2;
            }
            if (isSettledDuelChallenge(challenge)) return 3;
            if (challenge?.score_submitted_at) return challenge.opponent_id ? 1 : 2;
            if (status === 'playing' || challenge?.opponent_id || status === 'solo') return 0;
            return 2;
        }

        function createMatchFromAllChallenges() {
            closeAllChallenges();
            openGameOptions('8ball');
        }

        function renderActiveChallenges(containerId = 'home-active-challenges', showAll = false) {
            const container = document.getElementById(containerId);
            if (!container) return;
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id) {
                container.innerHTML = '<p class="text-xs text-slate-500">Log in to see your active 1v1 challenges.</p>';
                return;
            }
            const visibleStatuses = [
                'playing', 'queued', 'solo', 'matched', 'completed',
                'settled', 'tied', 'expired', 'forfeited', 'won_by_forfeit', 'lost_by_forfeit'
            ];
            void reconcileExpiredDuels().then(result => {
                if (result && (Number(result.expired_non_pool) > 0 || Number(result.expired_pool) > 0)) {
                    renderActiveChallenges(containerId, showAll);
                }
            });
            client.from('stake_challenges')
                .select('*')
                .eq('user_id', activeUser.id)
                .in('status', visibleStatuses)
                .order('created_at', { ascending: false })
                .limit(1000)
                .then(async ({ data, error }) => {
                    if (error) throw error;
                    if (!data || !data.length) {
                        container.innerHTML = showAll
                            ? '<p class="text-xs text-slate-500">No stake challenges or match history yet. Create a match to get started.</p>'
                            : '<p class="text-xs text-slate-500">No active challenges. Pick a game and stake to start.</p>';
                        return;
                    }
                    const poolChallenges = data.filter(ch => ch.game_id === '8ball');
                    const poolIds = poolChallenges.map(ch => String(ch.id));
                    const poolByChallenge = new Map();
                    if (poolIds.length) {
                        const [hostRows, guestRows] = await Promise.all([
                            client.from('pool_matches')
                                .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,status,pending_winner_seat,winner_id,turn_started_at,turn_history,created_at')
                                .in('player_a_challenge_id', poolIds),
                            client.from('pool_matches')
                                .select('challenge_id,player_a_id,player_b_id,player_a_challenge_id,player_b_challenge_id,current_turn,status,pending_winner_seat,winner_id,turn_started_at,turn_history,created_at')
                                .in('player_b_challenge_id', poolIds)
                        ]);
                        if (hostRows.error) throw hostRows.error;
                        if (guestRows.error) throw guestRows.error;
                        [...(hostRows.data || []), ...(guestRows.data || [])]
                            .forEach(row => {
                                if (row.player_a_challenge_id) poolByChallenge.set(String(row.player_a_challenge_id), row);
                                if (row.player_b_challenge_id) poolByChallenge.set(String(row.player_b_challenge_id), row);
                            });
                    }
                    const opponentIds = [...new Set([
                        ...data.filter(ch => ch.opponent_id && !ch.opponent_name).map(ch => String(ch.opponent_id)),
                        ...poolChallenges.map(ch => {
                        const row = poolByChallenge.get(String(ch.id));
                        if (!row?.player_b_id) return null;
                        return String(row.player_a_challenge_id) === String(ch.id) ? row.player_b_id : row.player_a_id;
                        }).filter(Boolean).map(String)
                    ])];
                    const opponentNames = new Map();
                    if (opponentIds.length) {
                        const { data: profiles, error: profileError } = await client
                            .from('public_profiles')
                            .select('user_id,username')
                            .in('user_id', opponentIds);
                        if (profileError) throw profileError;
                        (profiles || []).forEach(profile => opponentNames.set(String(profile.user_id), profile.username || 'Opponent'));
                    }

                    const responseChallengeIds = data
                        .filter(ch => ch.opponent_id && !ch.score_submitted_at && !isSettledDuelChallenge(ch))
                        .map(ch => String(ch.id));
                    const opponentSubmissionTimes = new Map();
                    if (responseChallengeIds.length) {
                        const { data: notifications, error: notificationError } = await client
                            .from('player_notifications')
                            .select('challenge_id,created_at')
                            .eq('user_id', activeUser.id)
                            .eq('kind', 'opponent_played')
                            .in('challenge_id', responseChallengeIds)
                            .order('created_at', { ascending: false });
                        if (notificationError) {
                            console.warn('Could not load opponent response deadlines:', notificationError);
                        } else {
                            (notifications || []).forEach(notification => {
                                const id = String(notification.challenge_id);
                                if (!opponentSubmissionTimes.has(id)) {
                                    opponentSubmissionTimes.set(id, notification.created_at);
                                }
                            });
                        }
                    }

                    const entries = data.map(ch => {
                        const poolMatch = ch.game_id === '8ball' ? poolByChallenge.get(String(ch.id)) : null;
                        const poolSeat = poolMatch
                            ? (String(poolMatch.player_a_challenge_id) === String(ch.id) ? 0 : 1)
                            : -1;
                        const poolOpponentId = poolMatch
                            ? (poolSeat === 0 ? poolMatch.player_b_id : poolMatch.player_a_id)
                            : null;
                        const poolOpponentName = poolOpponentId
                            ? (opponentNames.get(String(poolOpponentId)) || 'Opponent')
                            : null;
                        const poolTurnIsActive = poolMatch
                            && String(poolMatch.status).toLowerCase() === 'active'
                            && !!poolMatch.player_b_id
                            && poolMatch.pending_winner_seat == null;
                        const isYourPoolTurn = poolTurnIsActive && Number(poolMatch.current_turn) === poolSeat;
                        const poolTurnDeadline = poolTurnIsActive ? getPoolTurnDeadlineMs(poolMatch) : null;
                        const turnExpired = poolTurnDeadline != null && poolTurnDeadline <= Date.now();
                        const outcome = getDuelChallengeOutcome(ch, poolMatch);
                        const priority = getDuelChallengePriority(
                            ch, poolMatch, isYourPoolTurn, turnExpired, outcome
                        );
                        const poolWinnerId = String(poolMatch?.winner_id || '');
                        const pendingPoolOutcome = poolMatch
                            && String(poolMatch.status || '').toLowerCase() === 'completed'
                            && !outcome;
                        let displayStatus = String(ch.status || 'PENDING').toUpperCase();
                        let badgeClass = 'border-white/10 bg-white/5 text-slate-300';
                        let statusColor = 'text-slate-300';
                        let summary = '';

                        if (outcome) {
                            displayStatus = outcome;
                            statusColor = outcome === 'WON'
                                ? 'text-accentGreen'
                                : outcome === 'LOST' ? 'text-rose-400' : 'text-slate-200';
                            badgeClass = outcome === 'WON'
                                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                                : outcome === 'LOST'
                                    ? 'border-rose-400/40 bg-rose-500/15 text-rose-300'
                                    : 'border-slate-400/30 bg-slate-500/15 text-slate-200';
                            summary = getDuelFinancialSummary(ch, outcome);
                        } else if (pendingPoolOutcome) {
                            const tableOutcome = poolWinnerId
                                ? (poolWinnerId === String(activeUser.id) ? 'WON' : 'LOST')
                                : null;
                            displayStatus = tableOutcome
                                ? `${tableOutcome} · PAYOUT PENDING`
                                : 'RESULT PENDING';
                            statusColor = 'text-amber-300';
                            badgeClass = 'border-amber-400/40 bg-amber-500/15 text-amber-200';
                            summary = 'Pool result recorded · wallet settlement pending';
                        } else if (poolMatch) {
                            const poolStatus = String(poolMatch.status || '').toLowerCase();
                            if (poolMatch.pending_winner_seat != null) {
                                displayStatus = 'WAITING FOR OPPONENT';
                                statusColor = 'text-amber-300';
                                badgeClass = 'border-amber-400/40 bg-amber-500/15 text-amber-200';
                            } else if (!poolMatch.player_b_id) {
                                displayStatus = 'SEARCHING';
                                statusColor = 'text-amber-300';
                                badgeClass = 'border-amber-400/30 bg-amber-500/10 text-amber-200';
                            } else if (turnExpired) {
                                displayStatus = 'TURN EXPIRED';
                                statusColor = 'text-rose-300';
                                badgeClass = 'border-rose-400/40 bg-rose-500/15 text-rose-300';
                            } else if (isYourPoolTurn) {
                                displayStatus = 'YOUR TURN';
                                statusColor = 'text-emerald-300 animate-pulse';
                                badgeClass = 'border-emerald-300/40 bg-emerald-400/15 text-emerald-200';
                            } else {
                                displayStatus = `WAITING · ${poolOpponentName || 'OPPONENT'}`;
                                statusColor = 'text-cyan-300';
                                badgeClass = 'border-cyan-400/30 bg-cyan-500/15 text-cyan-200';
                            }
                            if (poolStatus === 'completed') summary = 'Pool table complete · confirming stake settlement';
                            else if (poolMatch.pending_winner_seat != null) summary = 'Your saved result is waiting for a rival';
                            else if (!poolMatch.player_b_id) summary = 'Open challenge · waiting for an opponent';
                            else if (turnExpired) summary = '30-minute turn expired · outcome pending';
                            else if (isYourPoolTurn) summary = 'Enter the table to take your 30-minute turn';
                            else summary = 'Your table is saved while your opponent takes their turn';
                        } else if (isSettledDuelChallenge(ch)) {
                            displayStatus = 'RESULT PENDING';
                            statusColor = 'text-amber-300';
                            badgeClass = 'border-amber-400/40 bg-amber-500/15 text-amber-200';
                        } else if (ch.score_submitted_at && ch.opponent_id) {
                            displayStatus = 'WAITING FOR OPPONENT';
                            statusColor = 'text-cyan-300';
                            badgeClass = 'border-cyan-400/30 bg-cyan-500/15 text-cyan-200';
                            summary = `Your score: ${Number(ch.score || 0).toLocaleString()} pts · waiting for opponent to finish`;
                        } else if (ch.score_submitted_at) {
                            displayStatus = 'SEARCHING';
                            statusColor = 'text-amber-300';
                            badgeClass = 'border-amber-400/30 bg-amber-500/10 text-amber-200';
                            summary = `Score banked (${Number(ch.score || 0).toLocaleString()} pts) · open for an opponent`;
                        } else if (ch.opponent_id || String(ch.status || '').toLowerCase() === 'playing'
                            || String(ch.status || '').toLowerCase() === 'solo') {
                            displayStatus = 'READY TO PLAY';
                            statusColor = 'text-emerald-300';
                            badgeClass = 'border-emerald-300/40 bg-emerald-400/15 text-emerald-200';
                            summary = ch.opponent_id
                                ? 'Play before the 30-minute deadline expires'
                                : 'Open run · score submits automatically when finished';
                        } else {
                            displayStatus = 'SEARCHING';
                            statusColor = 'text-amber-300';
                            badgeClass = 'border-amber-400/30 bg-amber-500/10 text-amber-200';
                            summary = 'Waiting for another player to accept';
                        }

                        const nonPoolDuelDeadline = !poolMatch && !outcome && !isSettledDuelChallenge(ch) && ch.opponent_id
                            ? getDuelMatchDeadlineMs(ch, opponentSubmissionTimes.get(String(ch.id)))
                            : null;
                        const deadlineMs = (priority === 0 || priority === 1)
                            ? (poolTurnDeadline ?? nonPoolDuelDeadline)
                            : null;
                        const timeLabel = getDuelChallengeTimeLabel(
                            ch, poolTurnDeadline, poolTurnIsActive, isYourPoolTurn, opponentSubmissionTimes.get(String(ch.id))
                        );
                        const createdAt = Date.parse(ch.created_at || '') || 0;
                        const settledAt = Date.parse(ch.settled_at || ch.created_at || '') || createdAt;
                        const opponentName = ch.opponent_name
                            || poolOpponentName
                            || opponentNames.get(String(ch.opponent_id || poolOpponentId || ''))
                            || (ch.opponent_id ? 'Opponent' : (ch.score_submitted_at ? 'Open challenge' : 'No opponent yet'));
                        const action = outcome || pendingPoolOutcome
                            ? 'result'
                            : priority === 0 ? 'enter' : 'status';
                        const gameTitle = GAME_CATALOG.find(g => g.id === ch.game_id)?.title || ch.game_id;
                        const isPoolRow = !!poolMatch && ch.game_id === '8ball';
                        return {
                            challenge: ch,
                            poolMatch,
                            poolTurnDeadline,
                            nonPoolDuelDeadline,
                            isYourPoolTurn,
                            turnExpired,
                            outcome,
                            priority,
                            deadlineMs: Number.isFinite(deadlineMs) ? deadlineMs : null,
                            createdAt,
                            settledAt,
                            displayStatus,
                            badgeClass,
                            statusColor,
                            summary,
                            timeLabel,
                            opponentName,
                            gameTitle,
                            action,
                            isPoolRow
                        };
                    });

                    entries.sort((a, b) => {
                        if (a.priority !== b.priority) return a.priority - b.priority;
                        if (a.priority === 0 || a.priority === 1) {
                            if (a.deadlineMs != null && b.deadlineMs != null && a.deadlineMs !== b.deadlineMs) {
                                return a.deadlineMs - b.deadlineMs;
                            }
                            if (a.deadlineMs != null && b.deadlineMs == null) return -1;
                            if (a.deadlineMs == null && b.deadlineMs != null) return 1;
                        }
                        const aTime = a.priority === 3 ? a.settledAt : a.createdAt;
                        const bTime = b.priority === 3 ? b.settledAt : b.createdAt;
                        if (aTime !== bTime) return bTime - aTime;
                        return String(a.challenge.id).localeCompare(String(b.challenge.id));
                    });

                    cachedStakeChallengeHistory = entries.map(entry => ({
                        id: String(entry.challenge.id),
                        gameId: entry.challenge.game_id,
                        gameTitle: entry.gameTitle,
                        stake: Number(entry.challenge.stake) || 0,
                        payout: Number(entry.challenge.payout) || 0,
                        score: entry.challenge.score,
                        opponentScore: entry.challenge.opponent_score,
                        opponentName: entry.opponentName,
                        outcome: entry.outcome,
                        displayStatus: entry.displayStatus,
                        summary: entry.summary,
                        isWaitingForOpponent: !entry.outcome && !!entry.challenge.score_submitted_at && !!entry.challenge.opponent_id,
                        settledAt: entry.challenge.settled_at || null,
                        createdAt: entry.challenge.created_at || null
                    }));
                    renderProfileRecentActivity();

                    const rowsToRender = showAll ? entries : entries.slice(0, 5);
                    container.innerHTML = rowsToRender.map(entry => {
                        const { challenge: ch, displayStatus, badgeClass, statusColor, summary, timeLabel } = entry;
                        const stake = `₦${Number(ch.stake).toLocaleString()} stake`;
                        const isReady = entry.priority === 0;
                        const showLivePoolClock = entry.isYourPoolTurn && !entry.turnExpired && entry.poolTurnDeadline != null;
                        const showLiveDuelClock = !showLivePoolClock && entry.nonPoolDuelDeadline != null;
                        return `<button type="button" data-challenge-id="${escapeFeedAttribute(ch.id)}" data-pool-row="${entry.isPoolRow ? '1' : '0'}" data-challenge-action="${entry.action}" class="w-full text-left flex items-center justify-between gap-3 rounded-xl border ${isReady ? 'border-emerald-300/40 bg-emerald-400/10' : entry.outcome === 'WON' ? 'border-emerald-400/20 bg-emerald-500/5' : entry.outcome === 'LOST' ? 'border-rose-400/20 bg-rose-500/5' : 'border-white/10 bg-cardBg'} px-4 py-3 cursor-pointer hover:bg-white/5 transition touch-manipulation" style="touch-action:manipulation;-webkit-tap-highlight-color:transparent">
                            <div class="min-w-0"><p data-challenge-game class="truncate text-xs font-bold">${escapeFeedAttribute(entry.gameTitle)}</p><p class="mt-0.5 truncate text-[10px] text-slate-400"><span data-challenge-stake>${stake}</span> · <span data-challenge-opponent>${escapeFeedAttribute(entry.opponentName)}</span></p>${summary ? `<p data-challenge-summary class="mt-1 truncate text-[10px] font-semibold ${entry.outcome === 'WON' ? 'text-emerald-300' : entry.outcome === 'LOST' ? 'text-rose-300' : entry.outcome === 'DRAW' ? 'text-slate-300' : 'text-slate-400'}">${escapeFeedAttribute(summary)}</p>` : ''}</div>
                            <span class="shrink-0 flex flex-col items-end gap-1 text-right"><span data-challenge-status class="inline-flex max-w-44 items-center rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${badgeClass} ${statusColor}">${escapeFeedAttribute(displayStatus)}</span><span data-challenge-time class="block text-[10px] font-semibold tabular-nums text-slate-400" ${showLiveDuelClock ? `data-duel-deadline="${entry.nonPoolDuelDeadline}"` : ''}>${escapeFeedAttribute(timeLabel)}</span>${showLivePoolClock ? `<span class="block text-[10px] font-semibold tabular-nums text-emerald-200" data-pool-turn-deadline="${entry.poolTurnDeadline}">${formatDuelRemainingTime(entry.poolTurnDeadline - Date.now())} remaining</span>` : ''}</span>
                        </button>`;
                    }).join('');
                    updatePoolTurnCountdowns();
                })
                .catch(error => {
                    console.error('Could not render active pool matches:', error);
                    container.innerHTML = '<p class="text-xs text-rose-300">Could not load active matches. Check your connection and try again.</p>';
                });
        }

        // One delegated listener for every challenge row, installed once.
        //
        // Rows are re-rendered constantly (realtime, poll, tab switch), so a
        // per-row listener would be rebound dozens of times; a delegated
        // handler on the document survives every re-render. `pointerdown` is
        // what opens the challenge, not `click`: on mobile a click can be
        // dropped by the 300ms delay or suppressed by the previous scroll, and
        // that is exactly the "tap does nothing until you press X" symptom.
        // A short guard keeps pointerdown + click from opening it twice.
        let lastChallengeOpenAt = 0;
        let pendingChallengeEntryId = null;
        let challengeEntryOpenedAt = 0;

        function openChallengeRow(target) {
            const row = target?.closest?.('[data-challenge-id]');
            if (!row) return false;
            const id = row.getAttribute('data-challenge-id');
            if (!id) return false;
            const now = Date.now();
            if (now - lastChallengeOpenAt < 700) return true;
            lastChallengeOpenAt = now;
            challengeEntryOpenedAt = now;
            pendingChallengeEntryId = String(id);
            const modal = document.getElementById('challenge-entry-modal');
            document.getElementById('challenge-entry-game').textContent =
                row.querySelector('[data-challenge-game]')?.textContent || 'Arcade Game';
            document.getElementById('challenge-entry-stake').textContent =
                row.querySelector('[data-challenge-stake]')?.textContent || 'Stake unavailable';
            document.getElementById('challenge-entry-opponent').textContent =
                row.querySelector('[data-challenge-opponent]')?.textContent || 'Opponent unavailable';
            document.getElementById('challenge-entry-status').textContent =
                row.querySelector('[data-challenge-status]')?.textContent || 'Status unavailable';
            document.getElementById('challenge-entry-time').textContent =
                row.querySelector('[data-challenge-time]')?.textContent || 'No countdown running';
            const summaryText = row.querySelector('[data-challenge-summary]')?.textContent || '';
            const summaryEl = document.getElementById('challenge-entry-summary');
            if (summaryEl) {
                summaryEl.textContent = summaryText;
                summaryEl.classList.toggle('hidden', !summaryText);
            }
            const titleEl = document.getElementById('challenge-entry-title');
            const confirmButton = document.getElementById('challenge-entry-confirm-btn');
            const action = row.getAttribute('data-challenge-action');
            if (titleEl) {
                titleEl.textContent = action === 'result'
                    ? 'View match result?'
                    : action === 'status' ? 'Check match status?' : 'Enter this challenge?';
            }
            if (confirmButton) {
                confirmButton.textContent = action === 'result'
                    ? 'View Result'
                    : action === 'status' ? 'Check Status' : 'Play Now / Enter Match';
            }
            if (modal) {
                modal.classList.remove('hidden');
                modal.classList.add('flex');
            }
            return true;
        }

        function cancelChallengeEntry(force = false) {
            if (!force && Date.now() - challengeEntryOpenedAt < 250) return;
            pendingChallengeEntryId = null;
            lastChallengeOpenAt = 0;
            const modal = document.getElementById('challenge-entry-modal');
            if (modal) {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
        }

        async function confirmChallengeEntry() {
            if (Date.now() - challengeEntryOpenedAt < 250) return;
            const challengeId = pendingChallengeEntryId;
            if (!challengeId) return;
            pendingChallengeEntryId = null;
            const modal = document.getElementById('challenge-entry-modal');
            if (modal) {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
            await openChallengeById(challengeId);
        }

        // Read the challenge fresh and hand it to showMatchResultFromStr(), so
        // opening never depends on the snapshot embedded when the list rendered.
        async function openChallengeById(challengeId) {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id) {
                setStakeErr('Sign in to open this challenge.');
                return;
            }
            try {
                const reconciled = await reconcileExpiredDuels(String(challengeId), true);
                let data = reconciled?.found === true ? reconciled.challenge : null;
                if (!data) {
                    const response = await client
                        .from('stake_challenges')
                        .select('*')
                        .eq('id', String(challengeId))
                        .eq('user_id', activeUser.id)
                        .maybeSingle()
                        .setHeader('Cache-Control', 'no-cache');
                    if (response.error) throw response.error;
                    data = response.data || null;
                }
                if (!data || String(data.status || '').toLowerCase() === 'cancelled') {
                    renderActiveChallenges();
                    const allChallenges = document.getElementById('all-challenges-modal');
                    if (allChallenges && !allChallenges.classList.contains('hidden')) {
                        renderActiveChallenges('all-active-challenges', true);
                    }
                    showActiveChallengeError(
                        data
                            ? 'This challenge was cancelled or expired. The list has been refreshed.'
                            : 'This challenge has expired, settled, or was removed. The list has been refreshed.'
                    );
                    return;
                }
                // Refresh list immediately if reconciliation just settled it.
                if (Number(reconciled?.expired_non_pool) > 0 || Number(reconciled?.expired_pool) > 0) {
                    renderActiveChallenges();
                }
                // The row started this: whatever it opens must not be buried
                // under the list it came from.
                closeAllChallenges();
                if (data.game_id === '8ball') {
                    selectedGameId = POOL_MATCH_GAME;
                    selectedGameTitle = '8-Ball Pool';
                    await checkPoolStatusNow(String(challengeId));
                    return;
                }
                await showMatchResultFromStr(btoa(encodeURIComponent(JSON.stringify(data))));
            } catch (error) {
                console.error('Could not open the challenge:', error);
                renderActiveChallenges();
                showActiveChallengeError(error?.message || 'Could not refresh this challenge. Please try again.');
            }
        }

        // Installed once: capture phase, so nothing inside the row can stop it.
        function installChallengeRowHandler() {
            if (window.__oddzoneChallengeRowsBound) return;
            window.__oddzoneChallengeRowsBound = true;
            const onActivate = event => {
                // Only a deliberate press on a ROW counts. Touching outside the
                // list (the backdrop, the X) must leave it alone.
                const row = event.target?.closest?.('[data-challenge-id]');
                if (!row) return;
                if (event.type === 'pointerdown' && event.button != null && event.button > 0) return;
                // Not preventDefault(): cancelling pointerdown also cancels the
                // click event on some mobile browsers, which is the tap we are
                // trying to guarantee. openChallengeRow() de-duplicates instead.
                openChallengeRow(row);
            };
            document.addEventListener('pointerdown', onActivate, { capture: true, passive: true });
            document.addEventListener('click', onActivate, { capture: true });
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    const entryModal = document.getElementById('challenge-entry-modal');
                    if (entryModal && !entryModal.classList.contains('hidden')) {
                        cancelChallengeEntry(true);
                        return;
                    }
                }
                if (event.key !== 'Enter' && event.key !== ' ') return;
                if (!event.target?.closest?.('[data-challenge-id]')) return;
                event.preventDefault();
                openChallengeRow(event.target);
            }, { capture: true });
        }
        installChallengeRowHandler();

        async function showMatchResultFromStr(encoded) {
            try {
                const ch = JSON.parse(decodeURIComponent(atob(encoded)));

                // Only show detailed result modal for resolved matches
                if (!isSettledDuelChallenge(ch)) {
                    activeStakeChallenge = ch;
                    selectedGameId = ch.game_id;
                    selectedStakeAmount = Number(ch.stake);
                    const game = GAME_CATALOG.find(candidate => candidate.id === ch.game_id);
                    selectedGameTitle = game?.title || ch.game_id;
                    const modal = document.getElementById('matchmaking-modal');
                    if (modal) modal.classList.remove('hidden');

                    if (ch.score_submitted_at) {
                        // REMOTE ASYNC: my run is submitted and the rival plays on
                        // their OWN device. There is nothing to watch and nothing
                        // to be prompted about -- this is a result, not a turn, and
                        // in particular not a request for either player to shoot
                        // "next". The modal is dismissible either way so nobody is
                        // held on a screen waiting for somebody else's move.
                        document.getElementById('matchmaking-status-title').textContent = ch.opponent_id
                            ? 'Waiting for Opponent'
                            : 'Score Banked · Searching';
                        document.getElementById('matchmaking-status-sub').textContent = ch.opponent_id
                            ? `Your ${Number(ch.score || 0).toLocaleString()} pts are locked in at ₦${Number(ch.stake).toLocaleString()}. Waiting for your opponent to finish — the match settles automatically once both scores are in.`
                            : `Your ${Number(ch.score || 0).toLocaleString()} pts are locked in at ₦${Number(ch.stake).toLocaleString()}. Searching for an opponent to accept your challenge.`;
                        document.getElementById('match-score-you').textContent = Number(ch.score || 0).toLocaleString();
                        const oppScoreEl = document.getElementById('match-score-opponent');
                        if (oppScoreEl) oppScoreEl.textContent = 'Pending';
                        document.getElementById('matchmaking-score-breakdown').classList.remove('hidden');
                        document.getElementById('matchmaking-cancel-btn').classList.remove('hidden');
                        document.getElementById('matchmaking-home-btn')?.classList.remove('hidden');
                        return;
                    }

                    if (ch.opponent_id) {
                        onDuelOpponentFound({
                            opponent_id: ch.opponent_id,
                            opponent_name: ch.opponent_name,
                            opponent_avatar: ch.opponent_avatar
                        }, ch);
                    } else if (ch.status === 'solo') {
                        ch.wasSolo = true;
                        closeMatchmakingModal();
                        launchGameModule('stake');
                    } else {
                        beginDuelSearch(ch);
                    }
                    return;
                }

                // It's a resolved match. Fetch opponent profile if possible
                // Snapshots taken at match time, so the card renders a name and
                // avatar even if the profile has since been edited.
                let oppName = ch.opponent_name || 'Opponent';
                let oppAvatar = ch.opponent_avatar || '';
                let oppScore = null;
                const client = getSupabaseAuthClient();
                if (ch.opponent_id) {
                    const opponentRow = await getSettledOpponentChallenge(ch).catch(() => null);
                    oppScore = ch.opponent_score ?? opponentRow?.score;
                    if (oppScore == null) {
                        const isForfeitOrExpired = String(ch.status || '').toLowerCase().includes('forfeit')
                            || String(ch.status || '').toLowerCase() === 'expired'
                            || ch.refund_amount != null;
                        if (isForfeitOrExpired) {
                            oppScore = 0;
                        } else {
                            throw new Error('The opponent’s final score is not available yet. Reopen this challenge in a moment.');
                        }
                    }
                } else {
                    oppScore = ch.opponent_score ?? 0;
                }
                const myScore = Number(ch.score) || 0;
                oppScore = Number(oppScore);
                if (!Number.isSafeInteger(myScore) || myScore < 0) {
                    throw new Error('Your final score could not be verified.');
                }
                if (!Number.isSafeInteger(oppScore) || oppScore < 0) {
                    throw new Error('The opponent’s final score could not be verified.');
                }

                if (client && ch.opponent_id && (oppName === 'Opponent' || !oppAvatar)) {
                    // The profiles table has a 'username' column, not 'name'.
                    // Selecting a column that does not exist makes PostgREST
                    // reject the whole query with a 400, so this used to always
                    // return null and the card fell back to the literal string
                    // "Opponent".
                    const profile = await fetchOpponentProfile(ch.opponent_id);
                    oppName = oppName === 'Opponent' ? profile.name : oppName;
                    oppAvatar = oppAvatar || profile.avatar;
                }

                showMatchResultModal({
                    gameId: ch.game_id,
                    stake: ch.stake,
                    payout: ch.payout || Math.floor(ch.stake * 1.8),
                    myScore: myScore,
                    oppScore: oppScore,
                    oppName: oppName,
                    oppAvatar: oppAvatar,
                    winnerId: ch.winner_id
                });
            } catch (e) {
                console.error("Error opening match result:", e);
            }
        }

        function showMatchResultModal(data) {
            const modal = document.getElementById('match-result-modal');
            if (!modal) return;

            const hasWinner = data.winnerId != null && String(data.winnerId) !== '';
            const isWin = hasWinner && String(data.winnerId) === String(activeUser?.id);
            const isTie = !hasWinner || data.isTie === true;
            const isLoss = hasWinner && !isWin && !isTie;

            // `payout` reaches this card from three places (the settle_duel
            // response, a re-read challenge row, and a realtime payload) and
            // the column defaults to 0. Formatting that straight into the
            // template produced "+₦NaN" for a missing value and "+₦0" for a
            // genuine win, so fall back to the same 1.8x figure the challenge
            // board uses when there is no usable payout on the row.
            const stakeAmount = Math.max(0, Number(data.stake) || 0);
            const payoutRaw = Number(data.payout);
            const payoutAmount = (Number.isFinite(payoutRaw) && payoutRaw > 0)
                ? payoutRaw
                : Math.floor(stakeAmount * 1.8);
            const netWin = Math.max(0, payoutAmount - stakeAmount);

            const headerBg = document.getElementById('mr-header-bg');
            const outcomeIcon = document.getElementById('mr-outcome-icon');
            const outcomeTitle = document.getElementById('mr-outcome-title');
            const outcomeBadge = document.getElementById('mr-outcome-badge');
            const outcomeAmount = document.getElementById('mr-outcome-amount');

            // Set styles based on outcome
            if (isWin) {
                headerBg.className = 'pt-8 pb-10 px-6 text-center relative overflow-hidden bg-gradient-to-br from-emerald-900 to-emerald-950';
                outcomeIcon.className = 'w-20 h-20 mx-auto rounded-full bg-emerald-500/20 border-4 border-emerald-500 flex items-center justify-center mb-4 shadow-xl shadow-emerald-500/20 z-10 relative';
                outcomeIcon.innerHTML = '<i class="fa-solid fa-trophy text-3xl text-emerald-400"></i>';
                if (outcomeBadge) {
                    outcomeBadge.textContent = 'WON';
                    outcomeBadge.className = 'inline-flex items-center rounded-full border border-emerald-300/40 bg-emerald-500/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-emerald-200 mb-2 relative z-10';
                }
                outcomeTitle.textContent = 'WIN';
                outcomeTitle.className = 'text-2xl font-black text-white uppercase tracking-wider relative z-10';
                outcomeAmount.textContent = `Payout ₦${payoutAmount.toLocaleString()} · Net +₦${netWin.toLocaleString()}`;
                outcomeAmount.className = 'text-sm font-bold text-emerald-300 mt-1.5 relative z-10';
            } else if (isLoss) {
                headerBg.className = 'pt-8 pb-10 px-6 text-center relative overflow-hidden bg-gradient-to-br from-rose-900 to-rose-950';
                outcomeIcon.className = 'w-20 h-20 mx-auto rounded-full bg-rose-500/20 border-4 border-rose-500 flex items-center justify-center mb-4 shadow-xl shadow-rose-500/20 z-10 relative';
                outcomeIcon.innerHTML = '<i class="fa-solid fa-skull text-3xl text-rose-400"></i>';
                if (outcomeBadge) {
                    outcomeBadge.textContent = 'LOST';
                    outcomeBadge.className = 'inline-flex items-center rounded-full border border-rose-300/40 bg-rose-500/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-200 mb-2 relative z-10';
                }
                outcomeTitle.textContent = 'LOSS';
                outcomeTitle.className = 'text-2xl font-black text-white uppercase tracking-wider relative z-10';
                outcomeAmount.textContent = `Stake lost · Net -₦${stakeAmount.toLocaleString()}`;
                outcomeAmount.className = 'text-sm font-bold text-rose-300 mt-1.5 relative z-10';
            } else {
                headerBg.className = 'pt-8 pb-10 px-6 text-center relative overflow-hidden bg-gradient-to-br from-slate-800 to-slate-900';
                outcomeIcon.className = 'w-20 h-20 mx-auto rounded-full bg-slate-500/20 border-4 border-slate-600 flex items-center justify-center mb-4 shadow-xl z-10 relative';
                outcomeIcon.innerHTML = '<i class="fa-solid fa-handshake text-3xl text-slate-400"></i>';
                if (outcomeBadge) {
                    outcomeBadge.textContent = 'DRAW';
                    outcomeBadge.className = 'inline-flex items-center rounded-full border border-slate-300/40 bg-slate-500/20 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-slate-200 mb-2 relative z-10';
                }
                outcomeTitle.textContent = 'DRAW';
                outcomeTitle.className = 'text-2xl font-black text-white uppercase tracking-wider relative z-10';
                outcomeAmount.textContent = `₦${stakeAmount.toLocaleString()} stake refunded · Net ₦0`;
                outcomeAmount.className = 'text-sm font-bold text-slate-300 mt-1.5 relative z-10';
            }

            // Set scores & players
            document.getElementById('mr-user-score').textContent = (Number(data.myScore) || 0).toLocaleString();
            document.getElementById('mr-opp-score').textContent = (Number(data.oppScore) || 0).toLocaleString();

            const myAvatar = getProfilePhoto();
            const userAvatarEl = document.getElementById('mr-user-avatar');
            if (myAvatar) {
                userAvatarEl.style.backgroundImage = `url('${myAvatar}')`;
                userAvatarEl.innerHTML = '';
            } else {
                userAvatarEl.style.backgroundImage = 'none';
                userAvatarEl.innerHTML = `<div class="w-full h-full flex items-center justify-center bg-slate-800 text-slate-500"><i class="fa-solid fa-user"></i></div>`;
            }

            const oppAvatarEl = document.getElementById('mr-opp-avatar');
            document.getElementById('mr-opp-name').textContent = data.oppName;
            if (data.oppAvatar) {
                oppAvatarEl.style.backgroundImage = `url('${data.oppAvatar}')`;
                oppAvatarEl.innerHTML = '';
            } else {
                oppAvatarEl.style.backgroundImage = 'none';
                oppAvatarEl.innerHTML = `<div class="w-full h-full flex items-center justify-center bg-slate-800 text-slate-500"><i class="fa-solid fa-user"></i></div>`;
            }

            // Set game info
            const gameTitle = GAME_CATALOG.find(g => g.id === data.gameId)?.title || data.gameId;
            document.getElementById('mr-game-title').textContent = gameTitle;
            document.getElementById('mr-rematch-amount').textContent = Number(data.stake).toLocaleString();

            // Set up rematch button
            const rematchBtn = document.getElementById('mr-rematch-btn');
            rematchBtn.className = 'w-full py-3.5 rounded-xl text-[#1a0e00] font-black text-xs uppercase tracking-wider transition hover:brightness-110 flex items-center justify-center gap-2 shadow-lg mb-3 ' +
                (isWin ? 'bg-gradient-to-r from-emerald-400 to-teal-500 shadow-emerald-500/20' :
                 isLoss ? 'bg-gradient-to-r from-amber-400 to-orange-500 shadow-orange-500/20' :
                 'bg-gradient-to-r from-cyan-400 to-blue-500 shadow-cyan-500/20');

            rematchBtn.onclick = () => {
                closeMatchResultModal();
                selectedGameId = data.gameId;
                selectedGameTitle = gameTitle;
                selectedGameUrl = GAME_CATALOG.find(g => g.id === data.gameId)?.url || GAME_CATALOG.find(g => g.id === data.gameId)?.path;
                selectedStakeAmount = data.stake;
                startStakeChallenge();
            };

            modal.classList.remove('hidden');
        }

        function closeMatchResultModal() {
            const modal = document.getElementById('match-result-modal');
            if (modal) modal.classList.add('hidden');
        }

        function closeMatchmakingModal() {
            const modal = document.getElementById('matchmaking-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            // Left populated, these would leak the last opponent's avatar and a
            // stale progress bar into the next duel, which opens on the same
            // screen.
            showSearchBar(false);
            setSearchProgress(0);
            hideOpponentCard();
            stopDuelSearch();
        }

        function closeMatchmakingAndGoGames() {

            closeMatchmakingModal();
            switchTab('games');
        }

        async function cancelActiveChallenge() {
            if (!activeStakeChallenge) { closeMatchmakingModal(); return; }
            const { id, status } = activeStakeChallenge;
            if (status === 'matched') {
                const titleEl = document.getElementById('matchmaking-status-title');
                const subEl = document.getElementById('matchmaking-status-sub');
                if (titleEl) titleEl.textContent = 'Match already settled';
                if (subEl) subEl.textContent = 'This challenge has been matched and cannot be cancelled.';
                return;
            }

            const client = getSupabaseAuthClient();
            if (!client || !activeUser.id) {
                const subEl = document.getElementById('matchmaking-status-sub');
                if (subEl) subEl.textContent = 'The server is unavailable. Your challenge is unchanged; reconnect before cancelling.';
                return;
            }

            try {
                const { data, error } = await client.rpc('cancel_duel', { p_challenge_id: id });
                if (error) throw error;
                if (data?.cancelled !== true || !Number.isFinite(Number(data.refunded))) {
                    throw new Error('The server did not confirm the challenge refund.');
                }
            } catch (e) {
                console.warn('cancel_duel failed:', e);
                const titleEl = document.getElementById('matchmaking-status-title');
                const subEl = document.getElementById('matchmaking-status-sub');
                if (titleEl) titleEl.textContent = 'Challenge not cancelled';
                if (subEl) subEl.textContent = e?.message || 'Could not cancel on the server. Your wallet was not changed.';
                return;
            }

            await refreshWalletFromServer();
            activeStakeChallenge = null;
            closeMatchmakingModal();
            renderActiveChallenges();
            renderProfileRecentActivity();
        }

        async function loadProfileFollowCounts() {
            const followersNode = document.getElementById('profile-followers-count');
            const followingNode = document.getElementById('profile-following-count');
            if (!followersNode || !followingNode) return;
            if (!activeUser?.id || activeUser.isGuest) {
                followersNode.textContent = '0';
                followingNode.textContent = '0';
                return;
            }

            followersNode.textContent = '…';
            followingNode.textContent = '…';
            const client = getSupabaseAuthClient();
            if (!client) {
                followersNode.textContent = '—';
                followingNode.textContent = '—';
                return;
            }

            try {
                const [followers, following] = await Promise.all([
                    client.from('user_follows')
                        .select('follower_id', { count: 'exact', head: true })
                        .eq('followed_id', activeUser.id),
                    client.from('user_follows')
                        .select('followed_id', { count: 'exact', head: true })
                        .eq('follower_id', activeUser.id)
                ]);
                if (followers.error) throw followers.error;
                if (following.error) throw following.error;
                followersNode.textContent = String(followers.count ?? 0);
                followingNode.textContent = String(following.count ?? 0);
            } catch (error) {
                console.error('Could not load real follower counts:', error);
                followersNode.textContent = '—';
                followingNode.textContent = '—';
            }
        }



        function launchGame(title, url, mode) {
            if (!url) {
                alert('This game is not available yet.');
                return;
            }

            document.getElementById('oddzone-game-frame').classList.add('hidden');
            document.getElementById('game-iframe').classList.remove('hidden');
            document.getElementById('game-scoreboard').classList.add('hidden');
            document.getElementById('arena-game-title').innerText = title;
            document.getElementById('arena-mode-badge').innerText = mode === 'free' ? 'Free Play' : '1v1 Match';
            document.getElementById('game-iframe').src = url;
            document.getElementById('game-arena-modal').classList.remove('hidden');
        }

        let pendingLaunchInfo = null;
        // The mode the current arena run was launched in. "Play Again" reuses
        // it so a free run stays free and a practice run stays practice.
        let pendingLaunchMode = 'free';

        function startArenaMatchNow() {
            const overlay = document.getElementById('arena-tap-to-start-overlay');
            if (overlay) overlay.classList.add('hidden');
            if (!pendingLaunchInfo) return;
            const { mode, gameId } = pendingLaunchInfo;
            const isTimedMode = mode === 'practice' || mode === 'stake' || mode === 'free';
            // Never start a second clock for the same run: the caller usually
            // started it already, and a duplicate would reset the score/deadline.
            if (isTimedMode && !(activeTimedMatch && !activeTimedMatch.completed && activeTimedMatch.gameId === gameId)) {
                startTimedMatch(mode, null, gameId);
            }
            if (gameId !== '8ball') {
                // Non-pool modules load fresh in startArenaLaunch() and reset on
                // start, so reading __oddzoneReadScore should be active immediately
                // (otherwise a game that doesn't emit oddzone:run-started would
                // report 0 when the match timer expires).
                preRunScoreIgnored = true;
            }
            try {
                const frame = document.getElementById('oddzone-game-frame');
                if (frame && frame.contentWindow) {
                    frame.contentWindow.__oddzoneStart?.();
                    frame.contentWindow.postMessage({ type: 'oddzone:start' }, '*');
                }
                const extFrame = document.getElementById('game-iframe');
                if (extFrame && extFrame.contentWindow) {
                    extFrame.contentWindow.postMessage({ type: 'oddzone:start' }, '*');
                }
            } catch(e) {}
            pendingLaunchInfo = null;
        }

        function openGameOptions(gameId) {
            const game = GAME_CATALOG.find(candidate => candidate.id === gameId);
            if (!game) return;
            selectedGameId = game.id;
            selectedGameTitle = game.title;
            selectedGameUrl = game.url || game.path;
            document.getElementById('game-options-title').innerText = game.title;
            // Reset stake UI to defaul
            selectedStakeAmount = 1000;
            selectStakeAmount(1000);
            const errEl = document.getElementById('stake-error-status');
            if (errEl) errEl.textContent = '';
            document.getElementById('stake-challenge-option')?.classList.toggle('hidden', game.supportsStake === false);
            renderGameLeaderboard(game.id);
            document.getElementById('game-options-modal').classList.remove('hidden');
        }

        function closeGameOptions() {
            document.getElementById('game-options-modal').classList.add('hidden');
        }

        function playSelectedGame() {
            closeGameOptions();
            // 8-Ball Pool: opening the game is also a matchmaking request.
            if (selectedGameId === '8ball') { void openPoolMatchmaking(); return; }
            launchGameModule('free');
        }

        function playOddZoneScorePractice() {
            closeGameOptions();
            launchGameModule('practice');
        }

        // The directory that index.html itself is served from, always with a
        // trailing slash.
        //
        // This repo is published as a PROJECT PAGE a
        // https://<user>.github.io/OddZone-Bet/, so the site root is
        // /OddZone-Bet/ and NOT /. A root-relative "/games/..." therefore
        // resolves against the host root, escapes the project directory, and
        // GitHub Pages answers with its 404 page. Deriving the base from the
        // document's own location is what keeps the games working whether the
        // app is hosted at the root, under a project sub-path, or opened
        // straight off disk.
        function getAppBasePath() {
            const path = window.location.pathname || '/';
            const lastSlash = path.lastIndexOf('/');
            // For "/OddZone-Bet/index.html" the base is "/OddZone-Bet/".
            // For "/" the base is "/" (already correct, no change needed).
            const base = lastSlash === -1 ? '/' : path.slice(0, lastSlash + 1);
            if (base.endsWith('/')) return base;
            // GitHub Pages also serves ".../OddZone-Bet" (no trailing slash).
            return base + '/';
        }

        // The directory names that make up the repo root, as they exist on disk.
        // GitHub Pages matches paths case-sensitively, so a catalog entry like
        // "games/standalone/8-Ball-Pool.html" would 404 even though the file is
        // right there as "8-ball-pool.html". Catalog paths are corrected against
        // this list before they are requested.
        const GAME_PATH_SEGMENT_CASE = {
            games: 'games',
            standalone: 'standalone',
            previews: 'previews',
            hextris: 'hextris',
            'cave-runner': 'cave-runner',
            dist: 'dist',
            block_blast: 'block_blast'
        };
        const GAME_FILE_NAME_CASE = {
            '8-ball-pool.html': '8-ball-pool.html',
            'breakout.html': 'breakout.html',
            'classic-snake.html': 'classic-snake.html',
            'memory-match.html': 'memory-match.html',
            'piano-tiles.html': 'piano-tiles.html',
            'pipe-hopper.html': 'pipe-hopper.html',
            'rail-runner-3d.html': 'rail-runner-3d.html',
            'oddzone.html': 'oddzone.html',
            'index.html': 'index.html'
        };

        // Rewrites a repo-relative game path to the exact on-disk casing.
        function canonicalGamePath(pathOrUrl) {
            const raw = String(pathOrUrl || '').trim();
            if (!raw) return '';
            if (/^(https?:|data:|blob:)/i.test(raw) || raw.startsWith('//')) return raw;

            const [pathPart, ...rest] = raw.split('?');
            const suffix = rest.length ? '?' + rest.join('?') : '';
            const segments = pathPart.replace(/\\/g, '/').split('/').filter(Boolean);
            const canonical = segments.map((segment, index) => {
                const isLast = index === segments.length - 1;
                const lower = segment.toLowerCase();
                if (isLast && GAME_FILE_NAME_CASE[lower]) return GAME_FILE_NAME_CASE[lower];
                return GAME_PATH_SEGMENT_CASE[lower] || lower;
            });
            return canonical.join('/') + suffix;
        }

        // Builds a same-origin URL for a game file. The catalog stores paths
        // relative to the REPO ROOT, so a leading "./" or "/" is stripped, then
        // the result is re-based onto the app's own directory. Without the
        // re-basing you get "/games/games/..." (double prefix) or
        // "//games/..." (protocol-relative, which the browser treats as
        // http://games/... — a different host entirely).
        function resolveGameUrl(pathOrUrl) {
            const raw = String(pathOrUrl || '').trim();
            if (!raw) return '';
            // Absolute URLs, data: and blob: are used as-is.
            if (/^(https?:|data:|blob:)/i.test(raw)) return raw;

            // A protocol-relative URL ("//host/x") is a DIFFERENT origin, not a
            // local file, so it must never be rebased onto the app directory.
            if (raw.startsWith('//')) return raw;

            // Strip any leading "./" or "/" so the path is repo-root relative,
            // and fix the casing before anything is requested from the host.
            let cleaned = canonicalGamePath(raw.replace(/^\.\//, '').replace(/^\/+/, ''));
            if (!cleaned) return '';

            // Collapse an accidentally duplicated "games/games/..." prefix, so
            // editing a catalog path that way still resolves.
            while (/^games\/games\//i.test(cleaned)) cleaned = cleaned.slice(6);

            const base = getAppBasePath();
            return base + cleaned;
        }

        // resolveGameUrl() now always returns a path under the app's own
        // directory, so it is correct on a sub-path and on disk alike. This
        // wrapper remains for the call sites that expect a "build" step.
        function buildGameUrl(pathOrUrl) {
            return resolveGameUrl(pathOrUrl);
        }

        // ── game availability preflight ──────────────────────────────────────
        // A single-page app cannot be told by the browser that an <iframe> 404'd:
        // no `error` event fires and the load event succeeds, so the frame simply
        // renders GitHub Pages' "That page isn't in the arena" document and the
        // player is left staring at it. Fetching the file first turns a silen
        // 404 into a sentence the player can act on, and keeps the failure inside
        // our own UI instead of inside the iframe.
        const gameAvailabilityCache = new Map();

        async function checkGameFileAvailable(url) {
            if (!url) return false;
            if (gameAvailabilityCache.has(url)) return gameAvailabilityCache.get(url);
            const check = (async () => {
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 3500);
                try {
                    // HEAD first: GitHub Pages answers it for static files, and
                    // it avoids downloading a multi-megabyte bundle twice.
                    let res = await fetch(url, { method: 'HEAD', cache: 'no-store', signal: controller.signal });
                    if (res.status === 404 || res.status === 410) return false;
                    if (res.status === 405 || res.status === 501) {
                        res = await fetch(url, { method: 'GET', cache: 'no-store', signal: controller.signal });
                        if (res.status === 404 || res.status === 410) return false;
                    }
                    // Some static hosts and browser/proxy stacks refuse HEAD
                    // outright, or respond with 403/503/other transient statuses
                    // even though the game file is present and valid. Treat those
                    // as "unknown, not definitively missing" and let the iframe
                    // itself prove whether the page can actually render.
                    return res.ok || ![404, 410].includes(res.status);
                } catch (e) {
                    // A CORS or offline failure is not proof the file is missing;
                    // let the iframe try rather than blocking a working game.
                    console.warn('[OddZone] Game availability check failed for', url, e);
                    return true;
                } finally {
                    clearTimeout(timeout);
                }
            })();
            gameAvailabilityCache.set(url, check);
            return check;
        }

        function showArenaLoading(game, message = 'Loading game…') {
            const title = document.getElementById('arena-game-title');
            const badge = document.getElementById('arena-mode-badge');
            const text = document.getElementById('arena-loading-text');
            if (title) title.textContent = game?.title || '8-Ball Pool';
            if (badge) badge.textContent = message;
            if (text) text.textContent = message;
            document.getElementById('game-iframe')?.classList.add('hidden');
            document.getElementById('oddzone-game-frame')?.classList.add('hidden');
            document.getElementById('external-game-container')?.classList.remove('hidden');
            const indicator = document.getElementById('arena-loading-indicator');
            if (indicator) {
                indicator.classList.remove('hidden');
                indicator.classList.add('flex');
            }
            document.getElementById('game-arena-modal')?.classList.remove('hidden');
        }

        function hideArenaLoading() {
            const indicator = document.getElementById('arena-loading-indicator');
            if (indicator) {
                indicator.classList.add('hidden');
                indicator.classList.remove('flex');
            }
        }

        function launchGameModule(mode) {
            const game = GAME_CATALOG.find(candidate => candidate.id === selectedGameId);
            if (!game) return;

            // A launch always supersedes whatever the previous one left behind:
            // a stale pendingLaunchInfo would start a timed match for the OLD
            // game id the moment the new frame loaded.
            pendingLaunchInfo = null;
            pendingLaunchMode = mode;
            pendingLaunchInfo = { mode, gameId: game.id };

            // External games open in the iframe
            if (game.isExternal) {
                document.getElementById('arena-game-title').innerText = game.title;
                document.getElementById('arena-mode-badge').innerText = mode === 'practice' ? 'Practice · External' : 'Free Play';
                document.getElementById('oddzone-game-frame').classList.add('hidden');
                document.getElementById('game-iframe').classList.remove('hidden');
                document.getElementById('game-scoreboard').classList.add('hidden');
                // Same re-basing as buildGameUrl(): a root-relative url here
                // would escape the project directory on GitHub Pages.
                document.getElementById('game-iframe').src = resolveGameUrl(game.url);
                document.getElementById('game-arena-modal').classList.remove('hidden');
                // External modules start as soon as they load; the player is
                // never parked on a start overlay first.
                const overlay = document.getElementById('arena-tap-to-start-overlay');
                if (overlay) overlay.classList.add('hidden');
                pendingLaunchInfo = { mode, gameId: game.id };
                pendingLaunchMode = mode;
                startTimedMatch(mode, null, game.id);
                return;
            }

            const launchToken = ++gameLaunchToken;
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            activeTimedMatch = null;
            showArenaLoading(game, 'Loading game…');
            verifyGameFileThenLaunch(game, mode, launchToken);
        }

        // Confirms the game file is really published before the arena is shown,
        // so a missing file reports itself instead of rendering a 404 page
        // inside the play area.
        async function verifyGameFileThenLaunch(game, mode, launchToken) {
            const url = buildGameUrl(game.path);
            const available = await checkGameFileAvailable(url);
            // The player may have backed out, or started another game, while the
            // check was in flight.
            if (gameLaunchToken !== launchToken || selectedGameId !== game.id) return;
            if (!available) {
                showGameLoadError(game, `The game file is not on the server (${game.path}).`);
                return;
            }
            startArenaLaunch(game, mode, launchToken);
        }

        function startArenaLaunch(game, mode, launchToken) {
            // Every arena run is a timed run, free play included. A free rack
            // with no clock had no header score and no result to record: the
            // player could lose and nothing was ever banked. Free play now uses
            // the same 2-minute run clock as practice, so the header score is
            // live and a loss submits the score automatically.
            const isTimedMode = true;
            pendingTimedMatchMode = mode;
            // 8-Ball keeps its own HUD; every other game shows the header
            // scoreboard with the LIVE score, which is what the player watches.
            document.getElementById('game-scoreboard').classList.toggle('hidden', game.id === '8ball');
            const badgeLabel = game.id === '8ball'
                ? (mode === 'practice' ? '1-Minute Practice' : mode === 'stake' ? '1-Minute Run · async 1v1' : 'Free Play')
                : (mode === 'practice' ? '2-Minute Practice' : mode === 'stake' ? '1v1 Stake Duel' : '2-Minute Run');
            document.getElementById('arena-game-title').innerText = game.title;
            document.getElementById('arena-mode-badge').innerText = badgeLabel;
            pendingLaunchMode = mode;
            hideRunResultOverlay();
            document.getElementById('arena-tap-to-start-overlay')?.classList.add('hidden');
            document.getElementById('external-game-container').classList.remove('hidden');
            document.getElementById('game-iframe').classList.add('hidden');
            document.getElementById('oddzone-game-frame').classList.remove('hidden');
            document.getElementById('oddzone-game-frame').removeAttribute('srcdoc');
            const frame = document.getElementById('oddzone-game-frame');
            frame.onload = async () => {
                let href = '';
                try { href = frame.contentWindow?.location?.href || ''; } catch (e) {}
                // A blank/unloaded document is not this game: never start a
                // run for it (that is how "Play Again" finished instantly).
                if (!href || href === 'about:blank') return;
                if (gameLaunchToken !== launchToken || selectedGameId !== game.id) return;
                // GitHub Pages serves 404.html for a missing file. The load even
                // still fires and no `error` event ever does, so without this
                // check the player would get the 404 page with a "TAP TO START"
                // overlay on top of it and no explanation.
                let frameTitle = '';
                let frameText = '';
                try {
                    frameTitle = frame.contentDocument?.title || '';
                    frameText = frame.contentDocument?.body?.innerText || '';
                } catch (e) { /* cross-origin frame: cannot inspect, assume fine */ }
                if (/page not found/i.test(frameTitle) || /isn't in the arena/i.test(frameText)) {
                    showGameLoadError(game, `The server returned its 404 page for ${game.path}.`);
                    return;
                }
                hideArenaLoading();
                // Go STRAIGHT into play. The old flow forced the player to
                // press "Tap to Start" on an overlay before the module would
                // even begin -- and a module that could not accept the start
                // message left them staring at it. The module is started now,
                // as soon as it has loaded, and play begins on its own.
                pendingLaunchInfo = { mode, gameId: game.id };
                pendingTimedMatchMode = mode;
                if (activeTimedMatch && !activeTimedMatch.completed && activeTimedMatch.gameId === game.id) {
                    activeTimedMatch.frameReady = true;
                } else {
                    startTimedMatch(mode, null, game.id);
                    if (activeTimedMatch) activeTimedMatch.frameReady = true;
                }
                startArenaMatchNow();
            };
            frame.src = `${encodeURI(buildGameUrl(game.path))}?${buildGameQuery(game, mode)}`;
            document.getElementById('game-arena-modal').classList.remove('hidden');
            const exitBtn = document.getElementById('arena-exit-btn');
            if (exitBtn) exitBtn.disabled = false;
            if (game.id !== '8ball') {
                // Start the monotonic countdown on match mount so a slow or
                // missed iframe load event never leaves the timer frozen.
                startTimedMatch(mode, null, game.id);
                if (activeTimedMatch) activeTimedMatch.frameReady = false;
            }
            frame.onerror = () => showGameLoadError(game, `Could not load ${game.path}.`);
            // The start overlay is only a safety net: every launch path hides
            // it, so it can never sit on top of a live table.
            document.getElementById('arena-tap-to-start-overlay')?.classList.add('hidden');
            document.getElementById('game-scoreboard').classList.toggle('hidden', !isTimedMode || game.id === '8ball');
        }

        // Query string for a game iframe.
        //
        // Stake-backed 8-Ball uses a shared saved table and an authenticated
        // seat; other game modules keep the plain cache-busting parameter.
        //
        // Seat is decided by who created the challenge: the creator is Player 1
        // (host, breaks) and the player who accepted is Player 2 (guest).
        //
        // Stake-backed 8-Ball uses one shared pool_matches row. `asyncMatchId`
        // identifies that row; `turnSeat` identifies which authenticated
        // participant is opening it.
        function buildGameQuery(game, mode) {
            const params = new URLSearchParams();
            params.set('oddzoneRun', String(Date.now()));
            // The pool room is labelled with its host's real name, so a guest
            // can see who they are playing and the matchmaker can recognise a
            // player's own room.
            if (game && game.id === '8ball' && mode === 'stake' && activeUser?.name) {
                params.set('userName', String(activeUser.name));
            }
            const isLiveDuel = mode === 'stake' && game && game.id === '8ball';
            if (isLiveDuel) {
                const challenge = activeStakeChallenge;
                const challengeId = challenge && challenge.id ? String(challenge.id) : '';
                if (challengeId) {
                    // Player B joins the shared saved table using their own
                    // participant challenge row.
                    if (challenge.opponentScoreWaiting) {
                        params.set('matchId', String(challenge.sharedMatchId || challengeId));
                        params.set('asyncMatchId', String(challenge.sharedMatchId || challengeId));
                        params.set('seat', '1');
                        params.set('turnBased', '1');
                        params.set('turnSeat', '1');
                        params.set('event', 'rival');
                        if (challenge.opponentName) params.set('opponentName', String(challenge.opponentName));
                        const myId = (activeUser && activeUser.id) ? String(activeUser.id) : '';
                        if (myId) params.set('userId', myId);
                        return params.toString();
                    }
                    const me = (activeUser && activeUser.id) ? String(activeUser.id) : '';
                    // The host is always Player A and opens the first turn.
                    params.set('matchId', challengeId);
                    params.set('seat', '0');
                    params.set('turnBased', '1');
                    params.set('turnSeat', '0');
                    // Both seats share one async table; Player A may play before
                    // Player B accepts the challenge.
                    params.set('asyncMatchId', String(challenge.sharedMatchId || challengeId));
                    if (Number.isFinite(Number(challenge.opponentScore))) {
                        params.set('bankedScore', String(Math.max(0, Math.floor(Number(challenge.opponentScore)))));
                    }
                    if (challenge.opponentName) params.set('opponentName', String(challenge.opponentName));
                    if (me) params.set('userId', me);
                }
            }
            return params.toString();
        }

        async function savePracticeScore(result) {
            const score = Math.max(0, Math.floor(Number(result.score) || 0));
            const savedResult = {
                clientRunId: createStakeRequestId(),
                practiceSynced: false,
                game: GAME_CATALOG.find(game => game.id === result.gameId)?.title || 'Arcade Game',
                gameId: result.gameId,
                mode: result.mode,
                playerName: activeUser.name,
                playerEmail: activeUser.email,
                score,
                durationSeconds: result.durationSeconds,
                completedAt: result.completedAt
            };
            const scores = readLocalPracticeScores();
            scores.unshift(savedResult);
            saveLocalPracticeScores(scores);
            if (activeUser.id && !activeUser.isGuest && Array.isArray(serverPracticeScores)) {
                serverPracticeScores = [savedResult, ...serverPracticeScores].slice(0, 50);
            }
            practiceLeaderboardCache.clear();
            const badge = document.getElementById('arena-mode-badge');
            if (badge) badge.innerText = `${savedResult.game} · ${score.toLocaleString()} pts`;
            // Refresh every place the score surfaces so the number the player
            // just earned shows up immediately.
            renderDashboardScores();
            renderLocalScores();
            renderLocalScoreLeaderboard();
            renderProfileStats();
            updatePracticeDashboard();

            if (!activeUser.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) {
                setPracticeSyncStatus('Practice score saved on this device; reconnect to sync it.', true);
                return;
            }
            try {
                const { data, error } = await client.rpc('record_practice_score', {
                    p_client_run_id: savedResult.clientRunId,
                    p_game_id: savedResult.gameId,
                    p_score: score,
                    p_duration_seconds: Math.min(120, Math.max(1, Number(savedResult.durationSeconds) || 120))
                });
                if (error) throw error;
                if (!data?.id || data.client_run_id !== savedResult.clientRunId) {
                    throw new Error('The server did not confirm the saved practice score.');
                }

                savedResult.practiceSynced = true;
                markLocalPracticeScoreSynced(savedResult.clientRunId);
                serverPracticeScores = [
                    practiceScoreFromServer(data),
                    ...(serverPracticeScores || []).filter(item => item.clientRunId !== savedResult.clientRunId)
                ].slice(0, 50);
                practiceLeaderboardCache.clear();
                setPracticeSyncStatus('Practice score saved to your account.');
                renderDashboardScores();
                renderProfileStats();
            } catch (error) {
                console.warn('Could not save practice score to the server:', error);
                setPracticeSyncStatus(error?.message || 'Practice score is saved locally and will retry on your next sign in.', true);
            }
        }

        function renderProfileStats() {
            const trialsNode = document.getElementById('profile-trials');
            const bestNode = document.getElementById('profile-best');
            if (!trialsNode || !bestNode) return;
            const scores = readPracticeScores().filter(result =>
                !result.playerEmail || result.playerEmail.toLowerCase() === (activeUser.email || '').toLowerCase()
            );
            const best = scores.reduce((highest, result) => Math.max(highest, Number(result.score || 0)), 0);
            trialsNode.textContent = String(scores.length);
            bestNode.textContent = `${best.toLocaleString()} pts`;
            renderProfileRecentActivity();
        }

        // Start-of-run score problems: a module that has not installed its
        // reader yet, or a reader that still reports the PREVIOUS run's total,
        // used to be banked as this run's starting score. `peakBeforeRun` is
        // the highest value seen while the frame was still booting; the first
        // real report that drops below it is the new rack's 0 and clears it.
        let preRunScorePeak = 0;
        let preRunScoreIgnored = false;
        // The last score a module actually reported. Used when a module has no
        // __oddzoneReadScore reader (the message bridge is its only path).
        let lastReportedScore = 0;

        function readActiveGameScore() {
            const gameFrame = document.getElementById('oddzone-game-frame');
            try {
                const scoreReader = gameFrame?.contentWindow?.__oddzoneReadScore;
                if (typeof scoreReader !== 'function') {
                    // No reader in the module: the postMessage bridge is the
                    // score source, and ignoring it froze the header at 0.
                    return Math.max(0, Math.floor(Number(lastReportedScore) || 0));
                }
                const score = Number(scoreReader.call(gameFrame.contentWindow));
                if (!Number.isFinite(score)) return activeGameScore;
                const normalised = Math.max(0, Math.floor(score));
                if (!preRunScoreIgnored) {
                    // Still booting: remember the high-water mark, do not bank it.
                    preRunScorePeak = Math.max(preRunScorePeak, normalised);
                    return 0;
                }
                if (normalised < preRunScorePeak) {
                    // The module restarted its own counter: this is the fresh
                    // run, not a leftover from the rack before it.
                    preRunScorePeak = normalised;
                }
                return normalised;
            } catch (error) {
                return activeGameScore;
            }
        }

        // Reads the live score, but never lets it fall below what has already
        // been banked. A game that restarts (or resets itself) drops its own
        // counter to 0, which used to erase the player's progress mid-run.
        function readTimedGameScore() {
            const live = readActiveGameScore();
            return Math.max(bankedGameScore, live);
        }

        // A loss now ends the run and submits the score IMMEDIATELY.
        //
        // This used to bank the score and silently restart the game for the
        // whole remaining clock, so a player who crashed never saw a result
        // and their score was never recorded. Failing *is* the result:
        // finalise the match here, and the post-game screen offers another run.
        function handleGameOverInsideRun() {
            if (!activeTimedMatch || activeTimedMatch.ending || activeTimedMatch.completed) return;
            if (activeTimedMatch.awaitingRestart) return;
            const finalScore = readTimedGameScore();
            bankedGameScore = finalScore;
            activeGameScore = finalScore;
            updateScoreboard(finalScore);
            activeTimedMatch.lost = true;
            // Free play and practice: endTimedMatch() banks and records the
            // score on the spot (recordFreeRunScore / savePracticeScore). Stake
            // duels settle through the challenge, exactly as before.
            endTimedMatch();
        }

        // The header score element is the single place the live score lands.
        // Writing it only on change keeps the number stable and makes a stale
        // or zeroed paint impossible.
        let shownHeaderScore = -1;
        function updateScoreboard(score) {
            const value = Math.max(0, Math.floor(Number(score) || 0));
            const scoreElem = document.getElementById('match-score');
            if (scoreElem) scoreElem.textContent = value.toLocaleString();
            shownHeaderScore = value;
        }

        function showGameOverBanner() {
            const badge = document.getElementById('arena-mode-badge');
            if (!badge) return;
            badge.innerText = 'Game over — score saved, restarting…';
            clearTimeout(gameOverBannerTimer);
            gameOverBannerTimer = setTimeout(() => {
                if (!activeTimedMatch) return;
                badge.innerText = activeTimedMatch.mode === 'practice'
                    ? '2-Minute Practice'
                    : 'Match in progress';
            }, 2500);
        }

        function restartGameAfterLoss() {
            clearTimeout(gameRestartTimer);
            const delay = 700;
            gameRestartTimer = setTimeout(() => {
                if (!activeTimedMatch || activeTimedMatch.ending) return;
                try {
                    const frame = document.getElementById('oddzone-game-frame');
                    frame.contentWindow.__oddzoneStart?.();
                    // Modules that only listen on window (rather than exposing
                    // __oddzoneStart) restart from this message.
                    frame.contentWindow.postMessage({ type: 'oddzone:start' }, '*');
                } catch (e) { /* cross-origin game — nothing we can do */ }
                // Clear the guard whether or not the game accepted the restart,
                // so a game that cannot be restarted does not freeze the run.
                setTimeout(() => {
                    if (activeTimedMatch) activeTimedMatch.awaitingRestart = false;
                }, 400);
            }, delay);
        }

        function startTimedMatch(mode, matchId = null, gameId = selectedGameId) {
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            clearTimeout(gameRestartTimer);
            clearTimeout(gameOverBannerTimer);
            pendingTimedMatchMode = null;
            isGamePaused = false;
            pauseStartedAt = 0;
            document.getElementById('arena-pause-overlay')?.classList.add('hidden');
            const pauseIcon = document.getElementById('arena-pause-icon');
            if (pauseIcon) pauseIcon.className = 'fa-solid fa-pause text-xs text-slate-300';
            // A fresh run starts with nothing banked. Whatever the frame holds
            // right now is either 0 or the previous run's leftover total -- a
            // module restarts its own counter AFTER this point. Banking it
            // here made every game start at the last score instead of 0.
            preRunScorePeak = 0;
            preRunScoreIgnored = false;
            lastReportedScore = 0;
            activeGameScore = 0;
            bankedGameScore = 0;
            // 8-Ball Pool keeps its independent flow. Non-pool 1v1 stake duels
            // run on the server-persisted 30-minute deadline (falling back to 30m
            // when an open duel hasn't been paired yet); practice/free keep 2m.
            const nowMs = Date.now();
            const serverDuelEndMs = (mode === 'stake' && gameId !== '8ball')
                ? getDuelMatchDeadlineMs(activeStakeChallenge)
                : null;
            const defaultRunMs = gameId === '8ball'
                ? POOL_RUN_DURATION_MS
                : (mode === 'stake' ? DUEL_RESPONSE_DEADLINE_MS : MATCH_DURATION_MS);
            const resolvedEndMs = (serverDuelEndMs != null)
                ? serverDuelEndMs
                : nowMs + defaultRunMs;
            const runDurationMs = Math.max(0, resolvedEndMs - nowMs);
            const holdForOpponent = (mode === 'stake' && !!matchId && isLiveDuelGame(gameId))
                || (gameId === '8ball' && (mode === 'stake' || mode === 'practice'));
            const formatRunDuration = () => formatDuelRemainingTime(runDurationMs);
            activeTimedMatch = {
                mode,
                matchId,
                gameId,
                endTime: holdForOpponent ? null : resolvedEndMs,
                deadline: holdForOpponent ? null : performance.now() + runDurationMs,
                durationMs: defaultRunMs,
                held: holdForOpponent,
                frameReady: gameId === '8ball',
                autoSubmitted: false,
                ending: false,
                completed: false,
                restarts: 0,
                pairMatchId: null
            };
            document.getElementById('scoreboard-mode').innerText = gameId === '8ball'
                ? '1-Minute Run'
                : (mode === 'stake' ? '30-Min 1v1 Duel' : '2-Minute Match');
            document.getElementById('scoreboard-player').innerText = activeUser.name;
            updateScoreboard(activeGameScore);
            document.getElementById('match-timer').innerText = formatRunDuration();
            // Every non-pool run shows the live header score; the pool module
            // draws its own HUD on the table.
            document.getElementById('game-scoreboard').classList.toggle('hidden', gameId === '8ball');
            if (holdForOpponent) {
                document.getElementById('arena-mode-badge').innerText = 'Waiting for opponent…';
                document.getElementById('match-timer').classList.add('held');
                return;   // no interval yet — the clock starts in releaseHeldMatch()
            }
            if (activeTimedMatch.pairMatchId) {
                // The clock is the player's own run, not a countdown to an
                // opponent: say so, and keep it in live green.
                document.getElementById('arena-mode-badge').innerText = '1v1 Stake Duel · Your run';
                document.getElementById('scoreboard-mode').innerText = 'Stake · Solo run';
            }
            updateMatchTimer();
            matchTimerInterval = setInterval(updateMatchTimer, 100);
        }

        // True for the modules that support a live real-time duel.
        function isLiveDuelGame(gameId) {
            return gameId === '8ball';
        }

        // Read the pool module's run state without trusting it to exist: the
        // frame can still be booting (or be a different game entirely).
        function readPoolRunInfo() {
            const frame = document.getElementById('oddzone-game-frame');
            try {
                const win = frame && frame.contentWindow;
                if (!win || typeof win.__oddzoneRunInfo !== 'function') return null;
                return win.__oddzoneRunInfo() || null;
            } catch (e) { return null; }
        }

        // Start or mirror the clock owned by the active 8-Ball mode.
        function releasePoolRunClock() {
            // Only an 8-Ball match has a held pool clock. Returning false for
            // every other game is what let a non-pool run stay "held" forever:
            // the run clock never started and the match was never finalised.
            if (!activeTimedMatch || activeTimedMatch.gameId !== '8ball') return false;
            const info = readPoolRunInfo();
            if (info?.turnBased) {
                pendingLaunchInfo = null;
                activeTimedMatch.poolTurnBased = true;
                activeTimedMatch.held = false;
                activeTimedMatch.deadline = null;
                preRunScoreIgnored = true;
                document.getElementById('match-timer').classList.remove('held');
                const badge = document.getElementById('arena-mode-badge');
                if (badge) badge.innerText = '8-Ball Pool · per-shot clock';
                clearInterval(matchTimerInterval);
                updateMatchTimer();
                matchTimerInterval = setInterval(updateMatchTimer, 100);
                return true;
            }
            if (!activeTimedMatch.held) return false;
            if (info && info.timed === false) {
                // An untimed friendly rack: show it, but never count down.
                activeTimedMatch.held = true;
                return false;
            }
            pendingLaunchInfo = null;
            releaseHeldMatch();
            const badge = document.getElementById('arena-mode-badge');
            if (badge) badge.innerText = activeTimedMatch.mode === 'practice'
                ? '1-Minute Practice'
                : '1-Minute Run · score locked when it ends';
            return true;
        }

        // Park a running clock back at full time while the opponent connects.
        // Safe to call repeatedly; does nothing once the match is live or over.
        function holdMatchWhileWaiting() {
            if (!activeTimedMatch || activeTimedMatch.ending || activeTimedMatch.completed) return false;
            if (activeTimedMatch.held) return true;
            activeTimedMatch.held = true;
            activeTimedMatch.deadline = null;
            clearInterval(matchTimerInterval);
            matchTimerInterval = null;
            document.getElementById('match-timer').innerText =
                activeTimedMatch.gameId === '8ball' ? '01:00' : '02:00';
            document.getElementById('match-timer').classList.add('held');
            document.getElementById('arena-mode-badge').innerText = 'Waiting for opponent…';
            return true;
        }

        // Start the clock for a match that was created while waiting.
        // Called by the game iframe (via postMessage) once presence confirms
        // the opponent has joined and the waiting overlay is dismissed.
        function releaseHeldMatch() {
            if (!activeTimedMatch || !activeTimedMatch.held) return false;
            activeTimedMatch.held = false;
            // The run is live from here: the frame's boot guard is over, so its
            // counter is this rack's score and not the previous one's.
            preRunScoreIgnored = true;
            const heldDurationMs = activeTimedMatch.durationMs || MATCH_DURATION_MS;
            activeTimedMatch.endTime = Date.now() + heldDurationMs;
            activeTimedMatch.deadline = performance.now() + heldDurationMs;
            document.getElementById('match-timer').classList.remove('held');
            document.getElementById('arena-mode-badge').innerText = activeTimedMatch.gameId === '8ball'
                ? (activeTimedMatch.mode === 'practice' ? '1-Minute Practice' : '1-Minute Run')
                : (activeTimedMatch.mode === 'practice' ? '2-Minute Practice' : 'Match in progress');
            clearInterval(matchTimerInterval);
            updateMatchTimer();
            matchTimerInterval = setInterval(updateMatchTimer, 100);
            return true;
        }

        function checkActiveGameLoss() {
            const frame = document.getElementById('oddzone-game-frame');
            if (!frame || !frame.contentWindow) return false;
            try {
                if (typeof frame.contentWindow.__oddzoneIsOver === 'function') {
                    if (frame.contentWindow.__oddzoneIsOver()) return true;
                }
                if (frame.contentWindow.__oddzoneIsOver === true) return true;
                const doc = frame.contentDocument || frame.contentWindow.document;
                if (!doc) return false;
                const modal = doc.getElementById('game-over-modal');
                if (modal && window.getComputedStyle(modal).display !== 'none' && !modal.classList.contains('hidden')) return true;
                const starGameOver = doc.getElementById('gameOverScreen');
                if (starGameOver && !starGameOver.classList.contains('hidden')) return true;
            } catch(e) {}
            return false;
        }

        function updateMatchTimer() {
            if (!activeTimedMatch || activeTimedMatch.ending) return;
            let poolInfo = null;
            if (activeTimedMatch.gameId === '8ball') {
                poolInfo = readPoolRunInfo();
                if (poolInfo?.turnBased) activeTimedMatch.poolTurnBased = true;
                if (activeTimedMatch.poolTurnBased) {
                    if (Number.isFinite(Number(poolInfo?.shotRemaining))) {
                        const secs = Math.max(0, Math.ceil(Number(poolInfo.shotRemaining)));
                        document.getElementById('match-timer').innerText =
                            `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
                    }
                    return;
                }
            }
            if (activeTimedMatch.held) return; // created, but waiting for the opponent
            if (isGamePaused) return; // hold timer during pause

            if (activeTimedMatch.frameReady !== false) {
                const liveScore = readActiveGameScore();
                if (liveScore > bankedGameScore) bankedGameScore = liveScore;
                activeGameScore = bankedGameScore;
                if (activeGameScore > lastReportedScore) lastReportedScore = activeGameScore;
            }
            if (shownHeaderScore !== activeGameScore) updateScoreboard(activeGameScore);
            if (activeTimedMatch.gameId !== '8ball' && !activeTimedMatch.lost) {
                const modeEl = document.getElementById('scoreboard-mode');
                if (modeEl) {
                    modeEl.innerText = activeTimedMatch.mode === 'stake' ? '30-Min 1v1 Duel' : '2-Minute Match';
                }
            }

            if (activeTimedMatch.frameReady !== false && checkActiveGameLoss()) {
                handleGameOverInsideRun();
                return;
            }
            // 8-Ball: the module owns the one-minute clock (it starts on the
            // first shot and stops at zero). Mirror its number so the scoreboard
            // never disagrees with the table HUD, and let it end the run.
            if (activeTimedMatch.gameId === '8ball') {
                const info = readPoolRunInfo();
                if (info && info.started === false) return;   // clock has not begun
                if (info && Number.isFinite(info.remaining)) {
                    const secs = Math.max(0, Math.ceil(info.remaining));
                    document.getElementById('match-timer').innerText =
                        `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
                    return;   // the module finalises the run itself at zero
                }
                // No answer from the module: fall through to the arena clock.
            }
            const remainingMs = Number.isFinite(activeTimedMatch.endTime)
                ? Math.max(0, activeTimedMatch.endTime - Date.now())
                : Math.max(0, (activeTimedMatch.deadline || 0) - performance.now());
            const remainingSeconds = Math.ceil(remainingMs / 1000);
            const minutes = Math.floor(remainingSeconds / 60).toString().padStart(2, '0');
            const seconds = (remainingSeconds % 60).toString().padStart(2, '0');
            document.getElementById('match-timer').innerText = `${minutes}:${seconds}`;
            if (remainingMs <= 0 && !activeTimedMatch.autoSubmitted) {
                activeTimedMatch.autoSubmitted = true;
                endTimedMatch();
            }
        }

        function ensureStakeAttemptKey(challenge) {
            if (!challenge) return null;
            if (!challenge.attemptId) {
                challenge.attemptId = (typeof createStakeRequestId === 'function')
                    ? createStakeRequestId()
                    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            }
            challenge.idempotencyKey = `${challenge.id}:${challenge.attemptId}`;
            return challenge.idempotencyKey;
        }

        function endTimedMatch() {
            if (!activeTimedMatch || activeTimedMatch.ending) return;
            activeTimedMatch.ending = true;
            activeTimedMatch.autoSubmitted = true;
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            clearTimeout(gameRestartTimer);
            clearTimeout(gameOverBannerTimer);
            document.getElementById('match-timer').innerText = '00:00';
            document.getElementById('arena-mode-badge').innerText = 'Finalizing score...';
            const gameFrame = document.getElementById('oddzone-game-frame');
            const isPoolMatch = activeTimedMatch.gameId === '8ball';
            const liveScore = (!isPoolMatch || preRunScoreIgnored) ? readActiveGameScore() : 0;
            const finalScore = Math.max(bankedGameScore, lastReportedScore, liveScore);
            activeGameScore = finalScore;
            bankedGameScore = finalScore;
            updateScoreboard(finalScore);
            if (!isPoolMatch && activeStakeChallenge) {
                activeStakeChallenge.finalScore = finalScore;
                activeStakeChallenge.score = finalScore;
                ensureStakeAttemptKey(activeStakeChallenge);
            }
            if (!isPoolMatch) {
                // Hard 10-second guard so the header can never stay stuck on "Finalizing score...".
                const fallbackChallenge = activeStakeChallenge;
                matchFinishFallback = setTimeout(() => {
                    if (!fallbackChallenge || fallbackChallenge.finalizationSettled) return;
                    if (fallbackChallenge.finalizationDetached) return;
                    fallbackChallenge.finalizationInFlight = false;
                    closeGameArena();
                    const mm = document.getElementById('matchmaking-modal');
                    if (mm) mm.classList.remove('hidden');
                    const titleEl = document.getElementById('matchmaking-status-title');
                    const subEl = document.getElementById('matchmaking-status-sub');
                    const retryBtn = document.getElementById('matchmaking-retry-score-btn');
                    const homeBtn = document.getElementById('matchmaking-home-btn');
                    if (titleEl) titleEl.textContent = 'Score Not Submitted';
                    if (subEl) subEl.textContent = 'Submission took too long. Your saved score is safe — retry submission or exit to lobby.';
                    if (retryBtn) retryBtn.classList.remove('hidden');
                    if (homeBtn) homeBtn.classList.remove('hidden');
                }, 10500);
            }
            try {
                gameFrame.contentWindow.__oddzoneEnd?.();
            } catch (error) {
                console.error('Unable to stop the active game cleanly', error);
            }
            finishTimedMatch(finalScore).catch(error => {
                clearTimeout(matchFinishFallback);
                console.error('Could not finalise the timed match:', error);
                if (!isPoolMatch && activeStakeChallenge) {
                    activeStakeChallenge.finalizationInFlight = false;
                }
                closeGameArena();
                const mm = document.getElementById('matchmaking-modal');
                if (mm) mm.classList.remove('hidden');
                const titleEl = document.getElementById('matchmaking-status-title');
                const subEl = document.getElementById('matchmaking-status-sub');
                const retryBtn = document.getElementById('matchmaking-retry-score-btn');
                const homeBtn = document.getElementById('matchmaking-home-btn');
                if (titleEl) titleEl.textContent = 'Score Not Submitted';
                if (subEl) subEl.textContent = error?.message || 'We could not confirm your final score. Your saved score and stake are safe — retry submission.';
                if (retryBtn) retryBtn.classList.remove('hidden');
                if (homeBtn) homeBtn.classList.remove('hidden');
            });
        }

        async function submitDuelScoreWithRetry(client, challengeId, score, onAttempt = null, idempotencyKey = null) {
            const maxAttempts = 3;
            const totalBudgetMs = 10000;
            const startedAt = Date.now();
            let lastError = null;
            for (let attempt = 0; attempt < maxAttempts; attempt++) {
                const remainingMs = totalBudgetMs - (Date.now() - startedAt);
                if (remainingMs <= 250) {
                    lastError = lastError || new Error('Score submission timed out.');
                    break;
                }
                const attemptTimeoutMs = Math.min(4000, remainingMs);
                if (typeof onAttempt === 'function') onAttempt(attempt + 1, maxAttempts);
                let timeoutId;
                try {
                    const response = await Promise.race([
                        client.rpc('settle_duel', {
                            p_challenge_id: challengeId,
                            p_score: score
                        }),
                        new Promise((resolve, reject) => {
                            timeoutId = setTimeout(
                                () => reject(new Error('Score submission timed out.')),
                                attemptTimeoutMs
                            );
                        })
                    ]);
                    if (response.error) throw response.error;
                    if (!response.data || typeof response.data !== 'object') {
                        throw new Error('The server returned no score submission result.');
                    }
                    return response.data;
                } catch (error) {
                    lastError = error;
                    const message = String(error?.message || '');
                    const nonRetryable = /not found for this player|cancelled|must be signed in|non-negative final score/i.test(message);
                    if (nonRetryable || attempt >= maxAttempts - 1) break;
                    const backoffMs = Math.min(350 * (attempt + 1), Math.max(0, totalBudgetMs - (Date.now() - startedAt) - 500));
                    if (backoffMs > 0) await new Promise(resolve => setTimeout(resolve, backoffMs));
                } finally {
                    clearTimeout(timeoutId);
                }
            }
            if (idempotencyKey) {
                console.warn('[OddZone] Duel score submission exhausted retries for key:', idempotencyKey);
            }
            throw lastError || new Error('Could not submit the final score.');
        }

        async function finishTimedMatch(score) {
            if (!activeTimedMatch || activeTimedMatch.completed) return;
            activeTimedMatch.completed = true;
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            const completedAt = new Date().toISOString();
            const matchMode = activeTimedMatch.mode;
            const matchGameId = activeTimedMatch.gameId;
            const activeTimedMatchLost = activeTimedMatch.lost === true;
            if (matchMode === 'stake' && matchGameId === '8ball') {
                const frame = document.getElementById('oddzone-game-frame');
                try {
                    if (frame?.contentWindow?.__oddzonePoolOwnsResult?.()
                        || frame?.contentWindow?.__oddzoneTurnBased?.()) {
                        activeTimedMatch = null;
                        const badge = document.getElementById('arena-mode-badge');
                        if (badge) badge.innerText = 'Pool result saving…';
                        return;
                    }
                } catch (error) {
                    console.error('Unable to verify Pool result ownership.', error);
                }
            }
            activeTimedMatch = null;

            if (matchMode === 'stake' && activeStakeChallenge) {
                // Submit score for stake challenge
                const challenge = activeStakeChallenge;
                challenge.score = score;
                challenge.status = 'queued';
                challenge.finalizationInFlight = true;
                challenge.finalizationSettled = false;
                const attemptKey = ensureStakeAttemptKey(challenge);

                // Close game; only show matchmaking modal if the user has not already exited to lobby.
                const wasDetached = challenge.finalizationDetached === true;
                closeGameArena();
                const mm = document.getElementById('matchmaking-modal');
                if (mm && !wasDetached) mm.classList.remove('hidden');
                const titleEl = document.getElementById('matchmaking-status-title');
                const subEl = document.getElementById('matchmaking-status-sub');
                const homeBtn = document.getElementById('matchmaking-home-btn');
                const cancelBtn = document.getElementById('matchmaking-cancel-btn');
                const playMoreBtn = document.getElementById('matchmaking-play-more-btn');
                const doneBtn = document.getElementById('matchmaking-done-btn');
                const scoreYou = document.getElementById('match-score-you');
                const breakdown = document.getElementById('matchmaking-score-breakdown');
                const retryBtn = document.getElementById('matchmaking-retry-score-btn');
                const wasSolo = challenge.wasSolo === true;
                if (titleEl) titleEl.textContent = wasSolo ? 'Score Banked' : 'Searching for Opponent...';
                if (subEl) subEl.textContent = wasSolo
                    ? `Your solo score of ${score.toLocaleString()} pts is banked. It will be matched against another player's score at ₦${challenge.stake.toLocaleString()}.`
                    : `Your score: ${score.toLocaleString()} pts. Looking for another player at ₦${challenge.stake.toLocaleString()}...`;
                if (scoreYou) scoreYou.textContent = score.toLocaleString();
                if (breakdown) breakdown.classList.remove('hidden');
                if (homeBtn) homeBtn.classList.remove('hidden');
                if (cancelBtn) cancelBtn.classList.remove('hidden');
                if (playMoreBtn) playMoreBtn.classList.add('hidden');
                if (doneBtn) doneBtn.classList.add('hidden');
                if (retryBtn) retryBtn.classList.add('hidden');

                // Settle server-side via settle_duel().
                //
                // The old code did all of this in the browser: it wrote the
                // score, re-queried for an opponent, decided the winner and
                // then added the payout to wallet_balance itself. Two players
                // queueing at the same instant could both read the same
                // opponent row and both get paid, and the balance write was
                // freely editable in DevTools. settle_duel() does all of it in
                // one locked, server-side transaction.
                const client = getSupabaseAuthClient();
                if (client && activeUser?.id) {
                    let settled = null;
                    const submittedScore = Number.isSafeInteger(challenge.finalScore)
                        ? challenge.finalScore
                        : Math.max(0, Math.floor(Number(score) || 0));
                    challenge.finalScore = submittedScore;
                    challenge.score = submittedScore;
                    challenge.status = 'queued';
                    if (titleEl) titleEl.textContent = 'Submitting Score...';
                    if (subEl) subEl.textContent = 'Submitting your final score securely...';
                    try {
                        if (matchGameId === '8ball') {
                            const { data, error } = await client.rpc('settle_duel', {
                                p_challenge_id: challenge.id,
                                p_score: submittedScore
                            });
                            if (error) throw error;
                            settled = data;
                        } else {
                            settled = await submitDuelScoreWithRetry(
                                client,
                                challenge.id,
                                submittedScore,
                                (attempt, maxAttempts) => {
                                    if (titleEl) titleEl.textContent = attempt > 1
                                        ? `Retrying Submission (${attempt}/${maxAttempts})...`
                                        : 'Submitting Score...';
                                    if (subEl) subEl.textContent = attempt > 1
                                        ? `Reconnecting to submit your ${submittedScore.toLocaleString()} pts securely...`
                                        : `Submitting your final score (${submittedScore.toLocaleString()} pts) securely...`;
                                },
                                attemptKey
                            );
                        }
                        challenge.finalizationSettled = true;
                        clearTimeout(matchFinishFallback);
                        if (settled?.matched) void sendStakeMatchPush(challenge.id);
                    } catch (e) {
                        challenge.finalizationSettled = true;
                        clearTimeout(matchFinishFallback);
                        console.warn('settle_duel failed:', e);
                        if (titleEl) titleEl.textContent = 'Score Not Submitted';
                        if (subEl) {
                            subEl.textContent = 'We could not confirm your final score. Your saved score and stake are safe — retry submission when connected.';
                        }
                        if (retryBtn) retryBtn.classList.remove('hidden');
                        if (challenge.finalizationDetached) {
                            if (mm) mm.classList.remove('hidden');
                            if (homeBtn) homeBtn.classList.remove('hidden');
                        }
                    } finally {
                        challenge.finalizationInFlight = false;
                    }

                    if (settled?.matched && challenge.finalizationDetached) {
                        const detachedOutcome = settled.is_tie ? 'DRAW' : (settled.won ? 'WIN' : 'LOSS');
                        const detachedPayout = Number(settled.payout) > 0 ? Number(settled.payout) : Number(challenge.payout) || 0;
                        const detachedStake = Number(challenge.stake) || 0;
                        const detachedMoney = detachedOutcome === 'WIN'
                            ? `Payout ₦${detachedPayout.toLocaleString()} (Net +₦${Math.max(0, detachedPayout - detachedStake).toLocaleString()})`
                            : detachedOutcome === 'LOSS'
                                ? `Stake lost (-₦${detachedStake.toLocaleString()})`
                                : `₦${detachedStake.toLocaleString()} refunded`;
                        if (typeof addInAppNotification === 'function') {
                            addInAppNotification(
                                `Match Settled · ${detachedOutcome}`,
                                `You ${Number(settled.your_score ?? score).toLocaleString()} – ${Number(settled.opponent_score ?? 0).toLocaleString()} ${settled.opponent_name || 'Opponent'} · ${detachedMoney}`,
                                detachedOutcome === 'WIN' ? 'info' : detachedOutcome === 'LOSS' ? 'warning' : 'info',
                                `duel-settled-${challenge.id}`,
                                `duel_settled:${challenge.id}`,
                                challenge.id
                            );
                        }
                        activeStakeChallenge = null;
                        await refreshWalletFromServer();
                        try {
                            await refreshPracticeXpFromServer();
                        } catch (error) {
                            console.warn('Duel settled, but practice XP could not be refreshed:', error);
                            setPracticeSyncStatus('Duel settled, but practice XP could not be refreshed. It will sync next time.', true);
                        }
                        renderActiveChallenges();
                        renderDashboardScores();
                        return;
                    }

                    if (settled && settled.matched) {
                        if (retryBtn) retryBtn.classList.add('hidden');
                        if (mm) mm.classList.add('hidden');

                        // The opponent identity arrives in the settle response
                        // too, so the card does not depend on a profiles read.

                        // The server already snapshotted the opponent at match
                        // time, so no extra read is needed here.
                        let oppName = settled.opponent_name || 'Opponent';
                        let oppAvatar = settled.opponent_avatar || '';
                        if (settled.opponent_id && (oppName === 'Opponent' || !oppAvatar)) {
                            const profile = await fetchOpponentProfile(settled.opponent_id);
                            oppName = oppName === 'Opponent' ? profile.name : oppName;
                            oppAvatar = oppAvatar || profile.avatar;
                        }

                        const settledPayout = Number(settled.payout) > 0 ? Number(settled.payout) : challenge.payout;
                        showMatchResultModal({
                            gameId: challenge.gameId,
                            stake: challenge.stake,
                            payout: settledPayout,
                            myScore: Number(settled.your_score ?? score),
                            oppScore: Number(settled.opponent_score ?? 0),
                            oppName: oppName,
                            oppAvatar: oppAvatar,
                            isTie: settled.is_tie === true,
                            winnerId: settled.is_tie ? null : (settled.won ? activeUser.id : (settled.opponent_id || 'opponent'))
                        });

                        activeStakeChallenge = null;
                        // The server moved the money, so re-read the balance
                        await refreshWalletFromServer();
                        try {
                            await refreshPracticeXpFromServer();
                        } catch (error) {
                            console.warn('Duel settled, but practice XP could not be refreshed:', error);
                            setPracticeSyncStatus('Duel settled, but practice XP could not be refreshed. It will sync next time.', true);
                        }
                    } else if (settled) {
                        if (retryBtn) retryBtn.classList.add('hidden');
                        const oppScoreEl = document.getElementById('match-score-opponent');
                        if (oppScoreEl) oppScoreEl.textContent = 'Waiting…';
                        if (subEl) {
                            subEl.textContent = wasSolo
                                ? `Score submitted: ${submittedScore.toLocaleString()} pts. Any player can accept this ₦${challenge.stake.toLocaleString()} challenge and play their own run against it.`
                                : settled.opponent_id
                                ? `Your score (${submittedScore.toLocaleString()} pts) is locked in. Waiting for your opponent to finish — the match settles automatically once both scores are in.`
                                : `Your score (${submittedScore.toLocaleString()} pts) is locked in. Searching for an opponent — the match settles automatically once both scores are in.`;
                        }
                        if (titleEl) {
                            titleEl.textContent = wasSolo
                                ? 'Score Banked'
                                : settled.opponent_id ? 'Waiting for Opponent' : 'Score Submitted';
                        }
                        if (homeBtn) homeBtn.classList.remove('hidden');
                        if (cancelBtn) cancelBtn.classList.remove('hidden');
                    }
                }
                if (!client || !activeUser?.id) {
                    challenge.finalizationInFlight = false;
                    if (titleEl) titleEl.textContent = 'Score Not Submitted';
                    if (subEl) subEl.textContent = 'Could not reach the server to submit your score. Your saved score and stake are safe — retry when connected.';
                    if (retryBtn) retryBtn.classList.remove('hidden');
                    if (challenge.finalizationDetached) {
                        if (mm) mm.classList.remove('hidden');
                        if (homeBtn) homeBtn.classList.remove('hidden');
                    }
                }
                renderActiveChallenges();
                renderDashboardScores();
            } else if (matchMode === 'feedDuel') {
                console.error('Legacy feed duel mode cannot settle money. Start a server-backed challenge instead.');
                alert('This older challenge is not server-backed. Please create or accept a new challenge.');
            } else if (matchMode === 'practice') {
                // Practice mode — save score locally
                await savePracticeScore({
                    score,
                    gameId: matchGameId,
                    mode: matchMode,
                    durationSeconds: 120,
                    completedAt
                });
                showRunResultOverlay(score, activeTimedMatchLost);
            } else if (matchMode === 'free') {
                // Free play has no stake to settle, but the run still counts:
                // record it so it shows in Recent Activity, the profile and the
                // leaderboard immediately. Without this a free-play run (and
                // every run that ENDED because the player crashed) vanished.
                await recordFreeRunScore(score, matchGameId);
                showRunResultOverlay(score, activeTimedMatchLost);
            } else {
                console.error('Unsupported timed match mode:', matchMode);
            }
        }

        // A free-play run is banked the same way a practice run is, but is
        // labelled as free play in the history so the two never mix up.
        async function recordFreeRunScore(score, gameId) {
            const finalScore = Math.max(0, Math.floor(Number(score) || 0));
            const history = readPracticeScores();
            const entry = {
                clientRunId: createStakeRequestId(),
                practiceSynced: false,
                game: GAME_CATALOG.find(game => game.id === gameId)?.title || 'Arcade Game',
                gameId,
                mode: 'free',
                playerName: activeUser?.name || 'Player',
                playerEmail: activeUser?.email || '',
                score: finalScore,
                durationSeconds: 120,
                completedAt: new Date().toISOString()
            };
            saveLocalPracticeScores([entry, ...history].slice(0, 200));
            markLocalPracticeScoreSynced(entry.clientRunId, false);
            const badge = document.getElementById('arena-mode-badge');
            if (badge) badge.innerText = `Score saved · ${finalScore.toLocaleString()} pts`;
            renderDashboardScores();
            renderLocalScores();
            renderLocalScoreLeaderboard();
            renderProfileStats();
            renderProfileRecentActivity();
            updatePracticeDashboard();
            if (!activeUser?.id || activeUser.isGuest) return;
            const client = getSupabaseAuthClient();
            if (!client) return;
            try {
                const { error } = await client.rpc('record_practice_score', {
                    p_client_run_id: entry.clientRunId,
                    p_game_id: String(gameId || 'arcade'),
                    p_score: finalScore,
                    p_duration_seconds: 120
                });
                if (error) throw error;
                markLocalPracticeScoreSynced(entry.clientRunId);
                practiceLeaderboardCache.clear();
            } catch (error) {
                // The local entry is already recorded; the next sign-in retries.
                console.warn('Could not record the free-play score on the server:', error);
            }
        }

        // The end-of-run card for free play and practice. It replaces the old
        // behaviour of silently restarting the game: the player sees the score
        // that was just recorded and decides what happens next.
        function showRunResultOverlay(score, lost) {
            // Never leave a game's own frozen end screen visible under the
            // cards: it offers a "tap to retry" that belongs to the old run.
            hideGameOwnEndScreen();
            const overlay = document.getElementById('run-result-overlay');
            if (!overlay) return;
            const scoreEl = document.getElementById('run-result-score');
            if (scoreEl) scoreEl.textContent = Number(score || 0).toLocaleString();
            const titleEl = document.getElementById('run-result-title');
            if (titleEl) titleEl.textContent = lost ? 'Run Over' : 'Time Up';
            const subEl = overlay.querySelector('p');
            if (subEl) subEl.textContent = lost ? 'You lost this run — your score was saved.' : 'Your run finished — your score was saved.';
            const statusEl = document.getElementById('run-result-status');
            if (statusEl) {
                statusEl.textContent = activeUser?.id && !activeUser.isGuest
                    ? 'Saved to your account'
                    : 'Saved on this device';
            }
            overlay.classList.remove('hidden');
            overlay.classList.add('flex');
        }

        function hideRunResultOverlay() {
            const overlay = document.getElementById('run-result-overlay');
            if (!overlay) return;
            overlay.classList.add('hidden');
            overlay.classList.remove('flex');
        }

        // Modules draw their own "game over" panels (Cave Runner's
        // #game-over-modal, Star Shooter's #gameOverScreen, Pipe Hopper's canvas
        // banner...). Once the arena's result card is up, that panel is a
        // second, stale control surface -- and its "retry" button does nothing
        // for the run. Hide it for the current frame only; a fresh launch
        // reloads the document and restores it.
        function hideGameOwnEndScreen() {
            const frame = document.getElementById('oddzone-game-frame');
            try {
                const doc = frame?.contentDocument;
                if (!doc) return;
                ['game-over-modal', 'gameOverScreen', 'gameoverscreen', 'menu'].forEach(id => {
                    const el = doc.getElementById(id);
                    if (!el) return;
                    // `menu` is Cave Runner's/ Rail Runner's start menu: only hide
                    // it when the module is genuinely showing its end state.
                    if (id === 'menu' && !doc.getElementById('game-over-modal')) return;
                    el.style.display = 'none';
                });
            } catch (error) { /* cross-origin module: nothing to hide */ }
        }

        // "Play Again": same game, same mode, straight back into a live run --
        // never back to a menu.
        function playAgainFromRunResult() {
            hideRunResultOverlay();
            const gameId = selectedGameId;
            if (!gameId || gameId === '8ball') {
                void openPoolMatchmaking();
                return;
            }
            // A game that has finished often freezes its own loop (and may post
            // a final result). Re-entering the SAME document made "Play Again"
            // land straight back on its game-over screen, so the module is
            // loaded fresh: clear the frame first, then launch.
            resetGameFrame();
            // Populate the launch info synchronously: the game start is
            // triggered by the frame's own load, not by the launch caller.
            selectedGameId = gameId;
            launchGameModule(pendingLaunchMode || 'free');
        }

        // Unload whatever module is in the launch frame so the next launch
        // starts from a clean document (no finished loop, no stale globals).
        // The load handler is NOT cleared here: the launch that follows assigns
        // its own, and leaving this frame's handler in place let the blank
        // about:blank document trigger a start for the OLD run.
        function resetGameFrame() {
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            clearTimeout(gameRestartTimer);
            clearTimeout(gameOverBannerTimer);
            activeTimedMatch = null;
            const frame = document.getElementById('oddzone-game-frame');
            if (!frame) return;
            const previousToken = gameLaunchToken;
            frame.onload = null;
            frame.onerror = null;
            try { frame.src = 'about:blank'; } catch (error) { /* ignore */ }
            // The next launch bumps gameLaunchToken itself; this keeps the
            // frame from being treated as "still mounted" in between.
            if (gameLaunchToken === previousToken) gameLaunchToken++;
        }

        async function retryStakeScoreSubmission() {
            if (stakeScoreRetryInProgress) return;
            const challenge = activeStakeChallenge;
            const score = Number(challenge?.finalScore ?? challenge?.score);
            if (!challenge || !Number.isSafeInteger(score) || score < 0) {
                const subEl = document.getElementById('matchmaking-status-sub');
                if (subEl) subEl.textContent = 'There is no saved score available to retry.';
                return;
            }

            stakeScoreRetryInProgress = true;
            const button = document.getElementById('matchmaking-retry-score-btn');
            if (button) {
                button.disabled = true;
                button.textContent = 'Submitting…';
            }
            challenge.finalizationDetached = false;
            activeTimedMatch = { mode: 'stake', gameId: challenge.gameId, completed: false };
            try {
                await finishTimedMatch(score);
            } finally {
                stakeScoreRetryInProgress = false;
                if (button) {
                    button.disabled = false;
                    button.textContent = 'Retry Score Submission';
                }
            }
        }

        function createSkyPatrolGame() {
            // The opening script tag is assembled here rather than written as
            // a literal. The HTML parser ends a script element at the first
            // real close tag it finds inside the text, so these tags are kept
            // out of the source entirely: the generated game still gets them,
            // the outer document never mis-parses one.
            const OPEN_SCRIPT = '<' + 'script>';
            return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><style>
                *{box-sizing:border-box}html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#07111b;color:#e8f4ff;font-family:system-ui,sans-serif}canvas{display:block;width:100%;height:100%;touch-action:none}.help{position:absolute;left:0;right:0;bottom:16px;text-align:center;color:#b8cada;font-size:12px;text-shadow:0 1px 4px #000;pointer-events:none}
                <\/style></head><body><canvas id="field" aria-label="Sky Patrol arcade shooter"></canvas><div class="help">Move with A/D or arrow keys · Hold Space to fire · Touch and drag to steer</div>${OPEN_SCRIPT}
                (()=>{const canvas=document.getElementById('field'),ctx=canvas.getContext('2d');let width=0,height=0,scale=1,score=0,ended=false,shipX=.5,lastShot=0,lastSpawn=0,lastFrame=0;const keys=new Set(),shots=[],targets=[],stars=[];
                function resize(){scale=Math.min(window.devicePixelRatio||1,2);width=innerWidth;height=innerHeight;canvas.width=Math.floor(width*scale);canvas.height=Math.floor(height*scale);ctx.setTransform(scale,0,0,scale,0,0);stars.length=0;for(let index=0;index<70;index++)stars.push({x:Math.random()*width,y:Math.random()*height,size:Math.random()*1.8+.4,speed:Math.random()*24+12})}window.addEventListener('resize',resize);resize();
                function report(){parent.postMessage({type:'oddzone:score',score},'*')}function finish(){if(ended)return;ended=true;parent.postMessage({type:'oddzone:game-complete',score},'*')}
                // The arena posts oddzone:start on load and for every "Play Again":
                // the run must reset to 0 so the header follows the new run.
                window.addEventListener('message',event=>{if(event.source!==parent)return;if(!event.data||typeof event.data!=='object')return;if(event.data.type==='oddzone:end'){finish();return}if(event.data.type==='oddzone:start'){ended=false;score=0;targets.length=0;shots.length=0;lastFrame=performance.now();report();requestAnimationFrame(draw)}});window.addEventListener('keydown',event=>{keys.add(event.code);if(['ArrowLeft','ArrowRight','Space'].includes(event.code))event.preventDefault()});window.addEventListener('keyup',event=>keys.delete(event.code));
                canvas.addEventListener('pointerdown',event=>{shipX=Math.max(.05,Math.min(.95,event.clientX/width));keys.add('Space')});canvas.addEventListener('pointermove',event=>{if(event.buttons)shipX=Math.max(.05,Math.min(.95,event.clientX/width))});window.addEventListener('pointerup',()=>keys.delete('Space'));
                function draw(now){if(ended)return;const delta=Math.min((now-lastFrame)/1000,.04);lastFrame=now;ctx.clearRect(0,0,width,height);ctx.fillStyle='#07111b';ctx.fillRect(0,0,width,height);ctx.fillStyle='#b8e8ff';for(const star of stars){star.y=(star.y+star.speed*delta)%height;ctx.globalAlpha=.25+star.size/3;ctx.fillRect(star.x,star.y,star.size,star.size)}ctx.globalAlpha=1;
                if(keys.has('ArrowLeft')||keys.has('KeyA'))shipX=Math.max(.05,shipX-260*delta/width);if(keys.has('ArrowRight')||keys.has('KeyD'))shipX=Math.min(.95,shipX+260*delta/width);
                if(now-lastSpawn>650){lastSpawn=now;targets.push({x:Math.random()*(width-44)+22,y:-28,r:13+Math.random()*9,speed:100+Math.random()*75})}if(keys.has('Space')&&now-lastShot>190){lastShot=now;shots.push({x:shipX*width,y:height-76})}
                ctx.fillStyle='#65f2c2';ctx.beginPath();ctx.moveTo(shipX*width,height-90);ctx.lineTo(shipX*width-18,height-54);ctx.lineTo(shipX*width+18,height-54);ctx.closePath();ctx.fill();ctx.fillStyle='#d4fff1';ctx.fillRect(shipX*width-2,height-56,4,10);
                ctx.fillStyle='#8de7ff';for(let index=shots.length-1;index>=0;index--){const shot=shots[index];shot.y-=430*delta;ctx.fillRect(shot.x-2,shot.y-9,4,12);if(shot.y<-12)shots.splice(index,1)}
                for(let index=targets.length-1;index>=0;index--){const target=targets[index];target.y+=target.speed*delta;ctx.fillStyle='#ff8b72';ctx.beginPath();ctx.arc(target.x,target.y,target.r,0,Math.PI*2);ctx.fill();ctx.fillStyle='#ffd1a8';ctx.beginPath();ctx.arc(target.x-target.r*.25,target.y-target.r*.25,target.r*.25,0,Math.PI*2);ctx.fill();
                for(let shotIndex=shots.length-1;shotIndex>=0;shotIndex--){const shot=shots[shotIndex];if(Math.hypot(target.x-shot.x,target.y-shot.y)<target.r+5){targets.splice(index,1);shots.splice(shotIndex,1);score+=10;report();break}}if(targets[index]&&target.y>height+24)targets.splice(index,1)}requestAnimationFrame(draw)}window.__oddzoneReadScore=()=>score;window.__oddzoneStart=()=>{ended=false;score=0;report();lastFrame=performance.now();requestAnimationFrame(draw)};window.__oddzoneEnd=finish;window.__oddzoneIsOver=()=>ended;requestAnimationFrame(draw)})();
                <\/script></body></html>`;
        }

        function requestCashMatch(stake) {
            // Deprecated — stake flow now handled by startStakeChallenge()
            console.warn('requestCashMatch is deprecated. Use startStakeChallenge().');
        }

        function launchMatchmaking(title, url, stake) {
            requestCashMatch(stake);
        }

        function cancelMatchmaking() {
            clearTimeout(window.matchTimeout);
            document.getElementById('matchmaking-modal').classList.add('hidden');
        }

        function handleArenaCloseClick() {
            const challenge = activeStakeChallenge;
            const isPoolMatch = activeTimedMatch?.gameId === '8ball' || challenge?.gameId === '8ball';
            if (isPoolMatch) {
                if (activeTimedMatch?.mode === 'stake' || challenge?.finalizationInFlight) {
                    if (!isGamePaused) toggleInGamePause();
                    const scoreEl = document.getElementById('stake-exit-score');
                    if (scoreEl) scoreEl.textContent = Number(readActiveGameScore()).toLocaleString();
                    document.getElementById('stake-exit-submit-btn')?.classList.remove('hidden');
                    document.getElementById('stake-exit-keep-btn')?.classList.remove('hidden');
                    document.getElementById('stake-exit-lobby-btn')?.classList.add('hidden');
                    document.getElementById('stake-exit-confirm-title').textContent = 'Submit Your Score?';
                    document.getElementById('stake-exit-confirm-copy').textContent =
                        'Are you sure you want to finish and submit your score?';
                    document.getElementById('stake-exit-confirm-modal')?.classList.remove('hidden');
                    return;
                }
                closeGameArena();
                return;
            }
            // Non-pool games: X ALWAYS closes immediately during gameplay, pause,
            // game-over, or "Finalizing score...". Any in-flight submission keeps
            // running safely in the background with its idempotency key.
            if (activeTimedMatch?.mode === 'stake' || challenge?.finalizationInFlight) {
                forceExitToLobby();
                return;
            }
            closeGameArena();
        }

        // The X inside a game ends the run; the player must always be able to
        // reach the lobby from it, whoever posted it.
        window.handleArenaCloseClick = handleArenaCloseClick;

        function closeStakeExitConfirm() {
            document.getElementById('stake-exit-confirm-modal')?.classList.add('hidden');
            if (isGamePaused && (activeTimedMatch?.gameId === '8ball' || !activeTimedMatch?.ending)) {
                toggleInGamePause();
            }
        }

        function confirmSubmitStakeScore() {
            document.getElementById('stake-exit-confirm-modal')?.classList.add('hidden');
            const isPoolMatch = activeTimedMatch?.gameId === '8ball'
                || activeStakeChallenge?.gameId === '8ball';
            if (isPoolMatch) {
                if (isGamePaused) isGamePaused = false;
                endTimedMatch();
                return;
            }
            if (activeTimedMatch?.ending || activeStakeChallenge?.finalizationInFlight) {
                forceExitToLobby();
                return;
            }
            if (isGamePaused) toggleInGamePause();
            endTimedMatch();
        }

        function forceExitToLobby() {
            const challenge = activeStakeChallenge;
            if (activeTimedMatch?.gameId === '8ball' || challenge?.gameId === '8ball') return;
            if (challenge) {
                challenge.finalizationDetached = true;
                ensureStakeAttemptKey(challenge);
            }
            document.getElementById('stake-exit-confirm-modal')?.classList.add('hidden');

            if (activeTimedMatch?.mode === 'stake'
                && !activeTimedMatch.ending
                && !activeTimedMatch.completed) {
                endTimedMatch();
            }

            closeGameArena();
            switchTab('home');
            renderActiveChallenges();
        }
        window.forceExitToLobby = forceExitToLobby;

        function goToHomeFromMatchmaking() {
            closeMatchmakingModal();
            switchTab('home');
            renderActiveChallenges();
        }

        function showGameLoadError(game, detail) {
            hideArenaLoading();
            const overlay = document.getElementById('arena-tap-to-start-overlay');
            if (overlay) overlay.classList.add('hidden');
            console.error(`[OddZone] Failed to load game file for "${game?.id}"`, detail || '');
            const reason = detail ? `\n\n${detail}` : '';
            alert(`"${game?.title || 'This game'}" could not be loaded.${reason}\n\nPlease pull to refresh; if it keeps failing the game has not been published yet.`);
            closeGameArena();
        }

        function closeGameArena() {
            gameLaunchToken++;
            clearInterval(matchTimerInterval);
            clearTimeout(matchFinishFallback);
            clearTimeout(gameRestartTimer);
            clearTimeout(gameOverBannerTimer);
            activeTimedMatch = null;
            pendingTimedMatchMode = null;
            isGamePaused = false;
            pauseStartedAt = 0;
            // The arena is gone: the banner (and its countdown) belongs to the
            // lobby, not to a table the player has left.
            stopPoolTurnCountdown();
            hideArenaLoading();
            document.getElementById('arena-pause-overlay')?.classList.add('hidden');
            document.getElementById('stake-exit-confirm-modal')?.classList.add('hidden');
            const exitBtn = document.getElementById('arena-exit-btn');
            if (exitBtn) exitBtn.disabled = false;
            hideRunResultOverlay();
            const pauseIcon = document.getElementById('arena-pause-icon');
            if (pauseIcon) pauseIcon.className = 'fa-solid fa-pause text-xs';
            document.getElementById('game-scoreboard').classList.add('hidden');
            document.getElementById('game-arena-modal').classList.add('hidden');
            document.getElementById('game-iframe').src = '';
            document.getElementById('game-iframe').classList.remove('hidden');
            document.getElementById('oddzone-game-frame').onload = null;
            document.getElementById('oddzone-game-frame').onerror = null;
            document.getElementById('oddzone-game-frame').srcdoc = '';
            document.getElementById('oddzone-game-frame').src = '';
            document.getElementById('oddzone-game-frame').classList.add('hidden');
            document.getElementById('external-game-container').classList.remove('hidden');
            // Hide the matchmaking modal as well: leaving the arena from the
            // TURN SAVED screen must land on the LOBBY, not on a modal that is
            // still sitting underneath the hidden arena. The caller reopens it
            // when there is match status worth showing.
            document.getElementById('matchmaking-modal')?.classList.add('hidden');
        }

        // "Back to Lobby" from inside a game. The postMessage handler in this
        // file is the normal path; this helper is the belt-and-braces version
        // used when the frame is torn down before the message is dispatched.
        function exitArenaToLobby() {
            closeGameArena();
            try {
                switchTab('home');
            } catch (error) {
                console.warn('[OddZone] could not switch to the lobby tab:', error);
            }
        }

        async function logoutUser() {
            closeSettingsModal();
            localStorage.removeItem(STORAGE_KEYS.currentUser);
            const client = getSupabaseAuthClient();
            if (client) {
                if (activeUser?.id && !activeUser.isGuest) {
                    try { await removeCurrentPushSubscription(client); } catch (error) {
                        console.warn('[OddZone] Could not unregister push notifications during sign-out:', error);
                    }
                }
                try { await client.auth.signOut(); } catch (error) { /* stay on auth screen */ }
            }
            showAuthScreen();
            setAuthStatus('You are signed out.');
        }

        window.addEventListener('message', (event) => {
            if (!event.data || typeof event.data !== 'object') return;
            const gameFrame = document.getElementById('oddzone-game-frame');
            // Only a frame we started may drive the arena. `event.source` is
            // matched against BOTH the module frame and the external-game
            // iframe, because a re-launch swaps which one is on screen and a
            // message from the previous one is still a genuine result.
            const extFrame = document.getElementById('game-iframe');
            const fromModule = !!gameFrame?.contentWindow && event.source === gameFrame.contentWindow;
            const fromExternal = !!extFrame?.contentWindow && event.source === extFrame.contentWindow;
            if (!fromModule && !fromExternal) return;
            if (document.getElementById('game-arena-modal')?.classList.contains('hidden')) return;

        if (event.data.type === 'oddzone:pool-check-status') {
                clearInterval(matchTimerInterval);
                clearTimeout(matchFinishFallback);
                activeTimedMatch = null;
                const requestedId = String(event.data.challengeId || poolStatusChallengeId || '');
                closeGameArena();
                const modal = document.getElementById('matchmaking-modal');
                if (modal) modal.classList.remove('hidden');
                document.getElementById('matchmaking-done-btn')?.classList.remove('hidden');
                const checkBtn = document.getElementById('matchmaking-check-pool-btn');
                if (checkBtn) {
                    checkBtn.classList.remove('hidden');
                    checkBtn.disabled = true;
                    checkBtn.textContent = 'Checking…';
                }
                showPoolLobbyStatus('Checking match status…', 'Looking up your saved 8-Ball table…', requestedId);
                Promise.resolve(checkPoolStatusNow(requestedId))
                    .catch(error => {
                        console.error('[OddZone] pool status check failed:', error);
                        setStakeErr(error?.message || 'Could not check the match status. Tap Check Game Status to retry.');
                    })
                    .finally(() => {
                        const btn = document.getElementById('matchmaking-check-pool-btn');
                        if (btn) {
                            btn.disabled = false;
                            btn.textContent = 'Check Game Status';
                            btn.classList.toggle('hidden', !poolStatusChallengeId);
                        }
                    });
                return;
            }

            if (event.data.type === 'oddzone:pool-turn-saved') {
                clearInterval(matchTimerInterval);
                clearTimeout(matchFinishFallback);
                activeTimedMatch = null;
                pendingTimedMatchMode = null;
                document.getElementById('game-scoreboard')?.classList.add('hidden');
                document.getElementById('arena-mode-badge').textContent = 'Turn saved · return when notified';
                void sendPoolMatchPush(event.data.challengeId);
                return;
            }

            if (event.data.type === 'oddzone:pool-turn-sent'
                || event.data.type === 'oddzone:pool-turn-waiting'
                || event.data.type === 'oddzone:pool-match-complete') {
                clearInterval(matchTimerInterval);
                clearTimeout(matchFinishFallback);
                activeTimedMatch = null;
                // A finished match keeps the table (and its win/lose board) on
                // screen; only the "turn sent / waiting" screens hand control
                // back to the lobby.
                const matchFinished = event.data.type === 'oddzone:pool-match-complete';
                if (matchFinished) {
                    // Stay on the table: the module's own win/lose screen is the
                    // result board, and it must not be covered by the lobby.
                    document.getElementById('matchmaking-modal')?.classList.add('hidden');
                    void sendPoolMatchPush(event.data.challengeId);
                    return;
                }
                closeGameArena();
                const modal = document.getElementById('matchmaking-modal');
                if (modal) modal.classList.remove('hidden');
                showSearchBar(false);
                hideOpponentCard();
                document.getElementById('matchmaking-cancel-btn')?.classList.add('hidden');
                document.getElementById('matchmaking-play-more-btn')?.classList.add('hidden');
                document.getElementById('matchmaking-done-btn')?.classList.remove('hidden');
                document.getElementById('matchmaking-home-btn')?.classList.remove('hidden');
                if (event.data.type === 'oddzone:pool-turn-sent') {
                    showPoolLobbyStatus(
                        event.data.paired
                            ? `Paired with ${event.data.opponentName || 'Opponent'} — Waiting for their turn`
                            : 'Turn Sent! Searching for opponent...',
                        event.data.paired
                            ? 'Your turn is saved. Check Game Status or return to the lobby.'
                            : 'Your turn is saved. You can return to the lobby and check the match status later.',
                        event.data.challengeId
                    );
                } else if (event.data.type === 'oddzone:pool-turn-waiting') {
                    showPoolLobbyStatus(
                        event.data.matchDecided
                            ? 'Result Waiting for Rival'
                            : event.data.waitingForOpponent ? 'Searching for Opponent' : 'Waiting for Rival',
                        event.data.matchDecided
                            ? 'Your 8-ball result is saved. The match will settle when a rival accepts the challenge.'
                            : event.data.waitingForOpponent
                            ? 'Your turn is saved. Check back later from My Games.'
                            : 'Your pool table is saved. You will be notified when your next turn is ready.',
                        event.data.challengeId
                    );
                } else {
                    const winnerId = String(event.data.winnerId || event.data.winner || '');
                    const won = activeUser?.id && winnerId && winnerId !== 'Player_One' && winnerId !== 'Player_Two'
                        ? winnerId === String(activeUser.id)
                        : Number(event.data.winnerSeat) === Number(event.data.seat);
                    // The pool table's OWN win/lose board is already on screen
                    // inside the module and is the result the player should see:
                    // just label the header and refresh the challenge list.
                    const badge = document.getElementById('arena-mode-badge');
                    if (badge) badge.innerText = won ? 'Match won · result settled' : 'Match finished · result settled';
                    // Keep the settled challenge so the result can be reopened.
                    poolStatusChallengeId = event.data.challengeId ? String(event.data.challengeId) : poolStatusChallengeId;
                }
                renderActiveChallenges();
                return;
            }

            if (event.data.type === 'oddzone:close') {
                exitArenaToLobby();
                return;
            }
            if (!activeTimedMatch) {
                const lateType = String(event.data.type || '');
                const looksLikeEnd = lateType === 'oddzone:game-complete'
                    || lateType === 'oddzone:game-over'
                    || lateType === 'oddzone:gameover'
                    || lateType === 'gameOver';
                // A result that arrives AFTER the arena already finalised the
                // run (the message was queued behind oddzone:end()) must not
                // reopen or overwrite anything -- but it also must not be
                // silently dropped when nothing was recorded at all.
                if (looksLikeEnd) {
                    console.warn('[OddZone] late game result ignored (run already finalised):', event.data.score);
                }
                return;
            }

            const reportedScore = event.data.score;
            // A module may report its score as a NUMBER, as numeric text, or not
            // at all (e.g. a plain "game over"). A lost run must still bank and
            // submit the score that was earned, so accept every numeric form.
            const numericScore = typeof reportedScore === 'number'
                ? reportedScore
                : (typeof reportedScore === 'string' && reportedScore.trim() !== '' ? Number(reportedScore) : Number.NaN);
            const hasReportedScore = Number.isFinite(numericScore) && numericScore >= 0;
            const validScore = hasReportedScore ? Math.floor(numericScore) : 0;
            const isValidScore = hasReportedScore;
            if (event.data.type === 'oddzone:score') {
                if (!isValidScore) return;
                // Do NOT touch the boot guard here. A live score report is a
                // score, not proof the run has (re)started: flipping the guard
                // mid-boot banked the PREVIOUS rack's total as this run's, and
                // a module that reports 0 at the start kept it disabled.
                if (validScore <= lastReportedScore) {
                    // A module that restarted its own counter (new run, or a
                    // retry after death) drops to a lower number. Reset only
                    // the module's counter baseline; keep the match's banked
                    // high-water score so a restart cannot erase earned points.
                    if (validScore < lastReportedScore) {
                        lastReportedScore = validScore;
                        activeGameScore = bankedGameScore;
                        updateScoreboard(activeGameScore);
                    }
                    return;
                }
                lastReportedScore = validScore;
                if (validScore > bankedGameScore) bankedGameScore = validScore;
                activeGameScore = bankedGameScore;
                updateScoreboard(activeGameScore);
            } else if (event.data.type === 'oddzone:match-waiting') {
                // The game opened with a matchId but the rival has not arrived.
                // If a clock was already started (Tap-to-Start fired first),
                // park it back at full time until presence confirms the pair.
                holdMatchWhileWaiting();
            } else if (event.data.type === 'oddzone:match-ready') {
                // The game's presence channel confirmed both players are in the
                // room and the waiting overlay is gone. This is the only thing
                // that starts the clock for a held live duel.
                if (activeTimedMatch && activeTimedMatch.held) {
                    pendingLaunchInfo = null;
                    releaseHeldMatch();
                }
            } else if (event.data.type === 'oddzone:run-started') {
                // The module restarted its own rack: past this point its live
                // counter is the current run and safe to bank.
                preRunScoreIgnored = true;
                // 8-Ball: the player took their first shot, so the one minute
                // starts now. Sent by the module in addition to first-shot.
                if (activeTimedMatch && activeTimedMatch.gameId === '8ball') releasePoolRunClock();
            } else if (event.data.type === 'oddzone:pool-shot-clock') {
                if (activeTimedMatch && activeTimedMatch.gameId === '8ball') releasePoolRunClock();
            } else if (event.data.type === 'oddzone:first-shot') {
                // The module is playing a real rack now: bank its counter.
                preRunScoreIgnored = true;
                // Async Take Turns: there is no opponent presence to wait for --
                // the rack is already being played -- so the player's own first
                // shot is what unholds the clock. Without this the 2-minute
                // timer sat frozen at 02:00 for the whole match.
                if (activeTimedMatch && activeTimedMatch.held) {
                    if (activeTimedMatch.gameId === '8ball') {
                        releasePoolRunClock();
                    } else {
                        pendingLaunchInfo = null;
                        releaseHeldMatch();
                        const badge = document.getElementById('arena-mode-badge');
                        if (badge) badge.innerText = activeTimedMatch.pairMatchId
                            ? '1v1 Stake Duel · Your run'
                            : 'Take Turns · Match in progress';
                    }
                }
            } else if (event.data.type === 'oddzone:game-complete'
                || event.data.type === 'oddzone:game-over'
                || event.data.type === 'oddzone:gameover'
                || event.data.type === 'gameOver') {
                // A loss/crash/time-up is a real result: take the score the game
                // or the live counter reports, bank it, then save/submit it.
                preRunScoreIgnored = true;
                if (isValidScore && validScore > bankedGameScore) {
                    bankedGameScore = validScore;
                }
                const liveScore = readActiveGameScore();
                if (liveScore > bankedGameScore) bankedGameScore = liveScore;
                lastReportedScore = Math.max(lastReportedScore, bankedGameScore);
                activeGameScore = bankedGameScore;
                // A death mid-run banks the score and restarts the game; it does
                // not end the 2-minute match. Stake duels still end here.
                handleGameOverInsideRun();
            }
        });

        renderGameCards();
        renderLocalScores();
        renderRemoteScores();
        renderLocalScoreLeaderboard();
        renderProfileStats();
        if (typeof window.loadPendingBets === 'function') {
            window.loadPendingBets();
        }
        // ── SETTINGS MODAL ────────────────────────────────────────────────────

        let isGamePaused = false;
        let pauseStartedAt = 0;
        let isGameMuted = localStorage.getItem('oddzone-game-sound') === 'off';

        function toggleInGameSound() {
            isGameMuted = !isGameMuted;
            localStorage.setItem('oddzone-game-sound', isGameMuted ? 'off' : 'on');
            updateSoundUI();
            applyIframeSoundMute(isGameMuted);
        }

        function updateSoundUI() {
            const isMuted = localStorage.getItem('oddzone-game-sound') === 'off';
            const arenaIcon = document.getElementById('arena-sound-icon');
            const overlayIcon = document.getElementById('pause-overlay-sound-icon');
            const overlayText = document.getElementById('pause-overlay-sound-text');
            const settingsBadge = document.getElementById('settings-sound-status-badge');
            const settingsIcon = document.getElementById('settings-sound-icon');
            const settingsText = document.getElementById('settings-sound-btn-text');

            if (arenaIcon) {
                arenaIcon.className = isMuted ? 'fa-solid fa-volume-xmark text-xs text-rose-400' : 'fa-solid fa-volume-high text-xs text-slate-300';
            }
            if (overlayIcon) {
                overlayIcon.className = isMuted ? 'fa-solid fa-volume-xmark text-rose-400' : 'fa-solid fa-volume-high text-emerald-400';
            }
            if (overlayText) {
                overlayText.textContent = isMuted ? 'Game Sound: OFF (Muted)' : 'Game Sound: ON';
            }
            if (settingsBadge) {
                settingsBadge.textContent = isMuted ? 'OFF' : 'ON';
                settingsBadge.className = isMuted ? 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400' : 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-400/15 text-cyan-300';
            }
            if (settingsIcon) {
                settingsIcon.className = isMuted ? 'fa-solid fa-volume-xmark text-rose-400' : 'fa-solid fa-volume-high text-cyan-400';
            }
            if (settingsText) {
                settingsText.textContent = isMuted ? 'Sound Effects: Muted' : 'Sound Effects: Enabled';
            }
        }

        function applyIframeSoundMute(muted) {
            const frames = [document.getElementById('oddzone-game-frame'), document.getElementById('game-iframe')];
            frames.forEach(frame => {
                if (!frame) return;
                try {
                    frame.contentWindow?.postMessage({ type: 'oddzone:mute', muted }, '*');
                    frame.contentWindow?.postMessage({ type: 'mute', value: muted }, '*');
                } catch(e) {}
                try {
                    const doc = frame.contentDocument || frame.contentWindow?.document;
                    if (doc) {
                        doc.querySelectorAll('audio, video').forEach(el => { el.muted = muted; });
                    }
                } catch(e) {}
            });
        }

        function toggleSettingsSound() {
            toggleInGameSound();
        }

        function toggleInGamePause() {
            isGamePaused = !isGamePaused;
            const overlay = document.getElementById('arena-pause-overlay');
            const pauseIcon = document.getElementById('arena-pause-icon');

            if (isGamePaused) {
                pauseStartedAt = performance.now();
                if (overlay) overlay.classList.remove('hidden');
                if (pauseIcon) pauseIcon.className = 'fa-solid fa-play text-xs text-amber-400';
                try {
                    const frame = document.getElementById('oddzone-game-frame') || document.getElementById('game-iframe');
                    frame?.contentWindow?.postMessage({ type: 'oddzone:pause' }, '*');
                } catch(e) {}
            } else {
                if (activeTimedMatch && pauseStartedAt > 0) {
                    const pausedDuration = performance.now() - pauseStartedAt;
                    if (Number.isFinite(activeTimedMatch.endTime)) {
                        activeTimedMatch.endTime += pausedDuration;
                    }
                    if (Number.isFinite(activeTimedMatch.deadline)) {
                        activeTimedMatch.deadline += pausedDuration;
                    }
                }
                pauseStartedAt = 0;
                if (overlay) overlay.classList.add('hidden');
                if (pauseIcon) pauseIcon.className = 'fa-solid fa-pause text-xs text-slate-300';
                try {
                    const frame = document.getElementById('oddzone-game-frame') || document.getElementById('game-iframe');
                    frame?.contentWindow?.postMessage({ type: 'oddzone:resume' }, '*');
                } catch(e) {}
            }
        }

        let pushNotificationsEnabled = false;

        function setNotificationFeedback(message, isError = false) {
            const feedback = document.getElementById('settings-notif-feedback');
            if (!feedback) return;
            feedback.textContent = message || '';
            feedback.className = `text-[11px] leading-4 ${isError ? 'text-rose-300' : 'text-emerald-300'}`;
            feedback.hidden = !message;
        }

        function iosPushNeedsHomeScreen() {
            const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
                || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
            return isIOS && navigator.standalone !== true
                && typeof window.Notification === 'undefined';
        }

        function urlBase64ToUint8Array(value) {
            const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
            const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
            const binary = atob(padded);
            return Uint8Array.from(binary, character => character.charCodeAt(0));
        }

        async function invokePushAction(client, body) {
            const { data, error } = await client.functions.invoke('send-match-push', { body });
            if (error) throw error;
            if (data?.error) throw new Error(data.error);
            return data;
        }

        async function sendMatchPushEvent(action, challengeId) {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id || activeUser.isGuest || !challengeId) return;
            try {
                await invokePushAction(client, {
                    action,
                    challenge_id: String(challengeId)
                });
            } catch (error) {
                console.warn('[OddZone] Could not send a match push notification:', error);
            }
        }

        function sendStakeMatchPush(challengeId) {
            return sendMatchPushEvent('stake_changed', challengeId);
        }

        function sendPoolMatchPush(challengeId) {
            return sendMatchPushEvent('pool_turn_saved', challengeId);
        }

        async function currentPushSubscription() {
            if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
            const registration = await oddzoneServiceWorkerRegistrationPromise;
            if (!registration) return null;
            await navigator.serviceWorker.ready;
            return registration.pushManager.getSubscription();
        }

        async function removeCurrentPushSubscription(client) {
            const subscription = await currentPushSubscription();
            if (!subscription) return;
            await invokePushAction(client, {
                action: 'remove_subscription',
                endpoint: subscription.endpoint
            });
            await subscription.unsubscribe();
        }

        async function toggleSettingsNotifications() {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id || activeUser.isGuest) {
                setNotificationFeedback('Log in to enable match notifications.', true);
                return;
            }

            if (pushNotificationsEnabled) {
                try {
                    await removeCurrentPushSubscription(client);
                    setNotificationFeedback('Match notifications are disabled.');
                    await updateNotificationUI();
                } catch (error) {
                    console.error('[OddZone] Could not disable match notifications:', error);
                    setNotificationFeedback(error?.message || 'Could not disable match notifications.', true);
                }
                return;
            }

            if (!('serviceWorker' in navigator) || !('PushManager' in window)
                || typeof window.Notification === 'undefined') {
                setNotificationFeedback(
                    iosPushNeedsHomeScreen()
                        ? 'Add OddZone to your iPhone Home Screen to enable match alerts.'
                        : 'This browser does not support Web Push notifications.',
                    true
                );
                return;
            }

            try {
                const permissionRequest = window.Notification.permission === 'default'
                    ? window.Notification.requestPermission()
                    : Promise.resolve(window.Notification.permission);
                const permission = await permissionRequest;
                if (permission !== 'granted') {
                    throw new Error(permission === 'denied'
                        ? 'Notifications are blocked for OddZone in your browser settings.'
                        : 'Allow notifications to receive match alerts.');
                }

                const registration = await oddzoneServiceWorkerRegistrationPromise;
                if (!registration) throw new Error('The notification service worker could not be installed.');
                await navigator.serviceWorker.ready;
                const { publicKey } = await invokePushAction(client, { action: 'public_key' });
                if (typeof publicKey !== 'string' || !publicKey) {
                    throw new Error('The push service has no VAPID public key configured.');
                }

                const applicationServerKey = urlBase64ToUint8Array(publicKey);
                let subscription = await registration.pushManager.getSubscription();
                const previousKey = subscription?.options?.applicationServerKey;
                if (subscription && previousKey) {
                    const previousKeyBytes = new Uint8Array(previousKey);
                    if (previousKeyBytes.length !== applicationServerKey.length
                        || previousKeyBytes.some((byte, index) => byte !== applicationServerKey[index])) {
                        await subscription.unsubscribe();
                        subscription = null;
                    }
                }
                if (!subscription) {
                    subscription = await registration.pushManager.subscribe({
                        userVisibleOnly: true,
                        applicationServerKey
                    });
                }

                const details = subscription.toJSON();
                if (!details.endpoint || !details.keys?.p256dh || !details.keys?.auth) {
                    throw new Error('The browser returned an incomplete push subscription.');
                }
                await invokePushAction(client, {
                    action: 'register_subscription',
                    subscription: {
                        endpoint: details.endpoint,
                        keys: details.keys
                    },
                    user_agent: navigator.userAgent
                });
                setNotificationFeedback('Match notifications are enabled on this device.');
                await updateNotificationUI();
            } catch (error) {
                console.error('[OddZone] Could not enable match notifications:', error);
                setNotificationFeedback(error?.message || 'Could not enable match notifications.', true);
                await updateNotificationUI();
            }
        }

        async function updateNotificationUI() {
            const badge = document.getElementById('settings-notif-status-badge');
            const icon = document.getElementById('settings-notif-icon');
            const text = document.getElementById('settings-notif-btn-text');
            const button = document.getElementById('settings-notif-btn');
            const iosHelp = document.getElementById('settings-notif-ios-help');
            if (iosHelp) iosHelp.classList.toggle('hidden', !iosPushNeedsHomeScreen());

            let subscription = null;
            if (activeUser?.id && !activeUser.isGuest && window.Notification?.permission === 'granted') {
                try {
                    subscription = await currentPushSubscription();
                } catch (error) {
                    console.warn('[OddZone] Could not check this device’s push subscription:', error);
                }
            }
            pushNotificationsEnabled = Boolean(subscription);
            if (badge) {
                badge.textContent = pushNotificationsEnabled ? 'ENABLED'
                    : window.Notification?.permission === 'denied' ? 'BLOCKED' : 'OFF';
                badge.className = pushNotificationsEnabled
                    ? 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300'
                    : 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-500/15 text-slate-400';
            }
            if (icon) {
                icon.className = pushNotificationsEnabled
                    ? 'fa-solid fa-bell text-fuchsia-400'
                    : 'fa-solid fa-bell-slash text-slate-400';
            }
            if (text) {
                text.textContent = pushNotificationsEnabled
                    ? 'Disable Match Notifications'
                    : 'Enable Match Notifications';
            }
            if (button) {
                button.setAttribute('aria-pressed', String(pushNotificationsEnabled));
                button.disabled = !activeUser?.id || activeUser.isGuest;
            }
        }

        function openAboutModal() { document.getElementById('about-modal')?.classList.remove('hidden'); }
        function closeAboutModal() { document.getElementById('about-modal')?.classList.add('hidden'); }

        function openPrivacyModal() { document.getElementById('privacy-modal')?.classList.remove('hidden'); }
        function closePrivacyModal() { document.getElementById('privacy-modal')?.classList.add('hidden'); }

        function openTermsModal() { document.getElementById('terms-modal')?.classList.remove('hidden'); }
        function closeTermsModal() { document.getElementById('terms-modal')?.classList.add('hidden'); }

        function openDeleteAccountModal() { document.getElementById('delete-account-modal')?.classList.remove('hidden'); }
        function closeDeleteAccountModal() { document.getElementById('delete-account-modal')?.classList.add('hidden'); }

        async function confirmDeleteAccount() {
            closeDeleteAccountModal();
            closeSettingsModal();
            const client = getSupabaseAuthClient();
            if (client && activeUser.id) {
                if (!activeUser.isGuest) {
                    try { await removeCurrentPushSubscription(client); } catch (error) {
                        console.warn('[OddZone] Could not unregister push notifications before account deletion:', error);
                    }
                }
                try {
                    await client.from('profiles').delete().eq('id', activeUser.id);
                } catch(e) {}
                try {
                    await client.auth.signOut();
                } catch(e) {}
            }
            const keysToRemove = [
                STORAGE_KEYS.currentUser,
                STORAGE_KEYS.walletBalance,
                STORAGE_KEYS.withdrawals,
                STORAGE_KEYS.transactions,
                'oddzone-practice-scores',
                'oddzone-theme',
                'oddzone-game-sound',
                'oddzone-notifications'
            ];
            keysToRemove.forEach(k => localStorage.removeItem(k));
            showAuthScreen();
            setAuthStatus('Your account and local data have been permanently deleted.');
        }

        // Settings is a primary tab, not an overlay. `openSettingsModal()` is
        // kept as the name every existing caller uses, but it now navigates to
        // the tab so the bottom navigation stays visible and usable.
        function openSettingsModal() {
            closeGameOptions?.();
            switchTab('settings');
        }

        // Fill the Settings tab with the values that must be current when opened.
        function refreshSettingsTab() {
            const input = document.getElementById('settings-username-input');
            if (input) input.value = activeUser?.name || '';
            const msg = document.getElementById('settings-username-msg');
            if (msg) msg.textContent = '';
            const currentTheme = localStorage.getItem('oddzone-theme') || 'dark';
            updateThemeButtons(currentTheme);
            updateSoundUI();
            updateNotificationUI();
        }

        // Leaving Settings simply goes back to Home: there is no back arrow to
        // press and nothing to dismiss, because the tab was never a modal.
        function closeSettingsModal() {
            // A legacy `settings-modal` element may still exist from a cached
            // build; hide it if it does, then land on Home.
            document.getElementById('settings-modal')?.classList.add('hidden');
            if (!document.getElementById('view-settings')?.classList.contains('hidden')) {
                switchTab('home');
            }
        }

        async function saveSettingsUsername() {
            const input = document.getElementById('settings-username-input');
            const msgEl = document.getElementById('settings-username-msg');
            function setMsg(text, isErr) {
                if (msgEl) { msgEl.textContent = text; msgEl.style.color = isErr ? '#f87171' : '#86efac'; }
            }
            const newName = (input?.value || '').trim();
            if (!newName || newName.length < 3) { setMsg('Username must be at least 3 characters.', true); return; }
            if (newName.length > 20) { setMsg('Username must be 20 characters or less.', true); return; }
            if (!/^[a-zA-Z0-9_.\-]+$/.test(newName)) { setMsg('Only letters, numbers, _, . and - are allowed.', true); return; }
            activeUser.name = newName;
            saveCurrentUserSession(activeUser);
            const users = readUsers();
            const idx = users.findIndex(u => u.email.toLowerCase() === activeUser.email.toLowerCase());
            if (idx >= 0) { users[idx].name = newName; writeUsers(users); }
            const client = getSupabaseAuthClient();
            if (client && activeUser.id) {
                try { await client.from('profiles').update({ username: newName }).eq('id', activeUser.id); }
                catch (e) { console.warn('Username update (Supabase):', e); }
            }
            [document.getElementById('greeting-username'), document.getElementById('nav-greeting-name'), document.getElementById('profile-name')]
                .forEach(el => { if (el) el.textContent = newName; });
            const initials = newName.substring(0, 2).toUpperCase();
            ['user-avatar-initial', 'profile-initial'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = initials; });
            const friendNameEl = document.getElementById('friend-invite-name');
            if (friendNameEl) friendNameEl.textContent = `${newName}'s invite link`;
            setMsg(`Username updated to "${newName}"!`, false);
        }

        function setAppTheme(theme) {
            if (!['dark', 'light'].includes(theme)) return;
            localStorage.setItem('oddzone-theme', theme);
            applyTheme(theme);
            updateThemeButtons(theme);
        }

        function applyTheme(theme) {
            let themeStyle = document.getElementById('oddzone-theme-style');
            document.documentElement.dataset.theme = theme;
            if (theme === 'light') {
                if (!themeStyle) {
                    themeStyle = document.createElement('style');
                    themeStyle.id = 'oddzone-theme-style';
                    document.head.appendChild(themeStyle);
                }
                themeStyle.textContent = `
                    body { background-color: #f0f0f6 !important; color: #111827 !important; }
                    #app-container { background: #ffffff !important; }
                    .app-panel { background: #f5f5fb !important; border-color: rgba(0,0,0,0.08) !important; }
                    .app-row { background: #ebebf2 !important; border-color: rgba(0,0,0,0.07) !important; }
                    #top-nav-bar, #bottom-nav { background: rgba(255,255,255,0.97) !important; border-color: rgba(0,0,0,0.08) !important; }
                    .auth-input { background: #f3f3f9 !important; border-color: rgba(0,0,0,0.12) !important; color: #111827 !important; }
                    #main-scroll-area { background: #f0f0f6; }
                    .text-slate-300, .text-slate-400, .text-slate-500 { color: #6b7280 !important; }
                    .nav-item { color: #6b7280 !important; }
                    .nav-item.is-active { color: #7c4dff !important; }
                `;
            } else {
                if (!themeStyle) {
                    themeStyle = document.createElement('style');
                    themeStyle.id = 'oddzone-theme-style';
                    document.head.appendChild(themeStyle);
                }
                themeStyle.textContent = `
                    body { background-color: #080b12 !important; color: #f8fafc !important; }
                    #app-container { background: #0a0f18 !important; }
                    #main-scroll-area { background: linear-gradient(180deg, #0d1420, #090d15) !important; }
                    #top-nav-bar, #bottom-nav { background: rgba(11,17,28,0.97) !important; border-color: rgba(148,163,184,0.14) !important; }
                    .app-panel { background: #111827 !important; border-color: rgba(148,163,184,0.16) !important; }
                    .app-row { background: #0e1622 !important; border-color: rgba(148,163,184,0.14) !important; }
                    .bg-darkBg { background-color: #0b111b !important; }
                    .bg-cardBg { background-color: #111827 !important; }
                    .bg-cardHover { background-color: #1f2937 !important; }
                    .auth-input { background: #0d1420 !important; border-color: rgba(148,163,184,0.2) !important; color: #f8fafc !important; }
                    .nav-item { color: #94a3b8 !important; }
                    .nav-item.is-active { color: #67e8f9 !important; }
                `;
            }
            const themeColor = document.querySelector('meta[name="theme-color"]');
            if (themeColor) themeColor.content = theme === 'dark' ? '#0a0f18' : '#f0f0f6';
        }

        function updateThemeButtons(theme) {
            const darkBtn = document.getElementById('theme-dark-btn');
            const lightBtn = document.getElementById('theme-light-btn');
            if (!darkBtn || !lightBtn) return;
            if (theme === 'light') {
                darkBtn.className = 'rounded-xl border border-slate-300 bg-slate-100 py-2.5 text-xs font-semibold text-slate-600 transition';
                lightBtn.className = 'rounded-xl border border-amber-400 bg-amber-400/20 py-2.5 text-xs font-bold text-amber-600 transition';
            } else {
                darkBtn.className = 'rounded-xl border border-cyan-400 bg-cyan-400/15 py-2.5 text-xs font-bold text-cyan-200 transition';
                lightBtn.className = 'rounded-xl border border-slate-600 bg-slate-800 py-2.5 text-xs font-semibold text-slate-300 transition';
            }
        }

        // ── NOTIFICATIONS CENTER ─────────────────────────────────────────────
        const DEFAULT_NOTIFICATIONS = [
            { id: 'notif-1', title: 'Welcome to OddZone Arena!', desc: 'Practice games for free or stake real Naira in 1v1 skill duels.', time: 'Just now', icon: 'fa-trophy', tone: 'text-amber-400 bg-amber-400/20', read: false },
            { id: 'notif-3', title: '1v1 Custom Challenge Links', desc: 'Create custom duel links, send to friends on WhatsApp or Telegram, and battle!', time: 'Today', icon: 'fa-swords', tone: 'text-cyan-400 bg-cyan-400/20', read: false }
        ];
        let remoteDuelNotifications = [];

        function getStoredNotifications() {
            try {
                const stored = JSON.parse(localStorage.getItem('oddzone-user-notifications') || 'null');
                if (Array.isArray(stored) && stored.length) {
                    const seen = new Set();
                    const unique = stored.filter(notification => {
                        const key = notification.eventKey
                            || (notification.title === 'Match settled'
                                ? `${notification.title}:${notification.body || notification.desc || ''}`
                                : notification.id);
                        if (!key || seen.has(key)) return false;
                        seen.add(key);
                        return true;
                    });
                    if (unique.length !== stored.length) {
                        localStorage.setItem('oddzone-user-notifications', JSON.stringify(unique));
                    }
                    return unique;
                }
            } catch (e) {}
            return DEFAULT_NOTIFICATIONS;
        }

        function saveStoredNotifications(notifs) {
            localStorage.setItem('oddzone-user-notifications', JSON.stringify(notifs));
        }

        function openNotificationsModal() {
            const modal = document.getElementById('notifications-modal');
            if (modal) modal.classList.remove('hidden');
            renderNotifications();
            const status = document.getElementById('notifications-sync-status');
            if (status) status.textContent = '';
            loadDuelNotifications().catch(error => {
                console.error('Could not load duel notifications:', error);
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = error?.message || 'Could not load your latest challenge notifications.';
            });
        }

        function closeNotificationsModal() {
            document.getElementById('notifications-modal')?.classList.add('hidden');
        }

        async function openDuelFromNotification(challengeId, isPoolTurn = false) {
            if (!activeUser?.id || activeUser.isGuest) {
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = 'Sign in to open this challenge.';
                return;
            }
            if (isPoolTurn) {
                closeNotificationsModal();
                openPoolMatchById(challengeId);
                return;
            }
            const client = getSupabaseAuthClient();
            if (!client) {
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = 'The challenge service is unavailable.';
                return;
            }
            try {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('*')
                    .eq('id', challengeId)
                    .eq('user_id', activeUser.id)
                    .maybeSingle();
                if (error) throw error;
                if (!data) throw new Error('This challenge is no longer available.');
                closeNotificationsModal();
                if (data.game_id === '8ball'
                    && ['playing', 'queued'].includes(String(data.status || '').toLowerCase())
                    && !data.score_submitted_at && !data.settled_at) {
                    selectedGameId = '8ball';
                    selectedGameTitle = '8-Ball Pool';
                    await openPoolMatchmaking(String(challengeId));
                    return;
                }
                await showMatchResultFromStr(btoa(encodeURIComponent(JSON.stringify(data))));
            } catch (error) {
                const status = document.getElementById('notifications-sync-status');
                if (status) status.textContent = error?.message || 'Could not open this challenge.';
            }
        }

        function handlePendingPushRoute() {
            if (!activeUser?.id || activeUser.isGuest) return;
            const url = new URL(location.href);
            const challengeId = url.searchParams.get('push_challenge');
            if (!challengeId) return;
            const isPoolTurn = url.searchParams.get('push_pool') === '1';
            url.searchParams.delete('push_challenge');
            url.searchParams.delete('push_pool');
            history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
            if (isPoolTurn) openPoolMatchById(challengeId);
            else void openDuelFromNotification(challengeId);
        }

        let poolTurnNotificationsChannel = null;

        // Keep the notification-center rows current without raising in-app toasts.
        function isPoolTurnNotification(row) {
            const kind = String(row?.kind || '').toLowerCase();
            if (!kind || isPoolDeadlineNotification(row)) return false;
            return kind.includes('pool_turn') || kind.includes('pool-turn') || kind.includes('turn_ready');
        }

        function isPoolDeadlineNotification(row) {
            const kind = String(row?.kind || '').toLowerCase();
            return kind.includes('pool_turn_deadline') || kind.includes('pool_turn_timeout');
        }

        let poolTurnOpenInFlight = false;
        let poolTurnOpenStartedAt = 0;
        function openPoolMatchById(challengeId) {
            const id = String(challengeId || '');
            if (!id) return;
            if (poolTurnOpenInFlight && Date.now() - poolTurnOpenStartedAt < 15000) return;
            poolTurnOpenInFlight = true;
            poolTurnOpenStartedAt = Date.now();
            selectedGameId = POOL_MATCH_GAME;
            selectedGameTitle = '8-Ball Pool';
            poolStatusChallengeId = id;
            showArenaLoading({ title: '8-Ball Pool' }, 'Checking your turn…');
            Promise.resolve(checkPoolStatusNow(id))
                .catch(error => {
                    console.error('Could not open the pool match from a notification:', error);
                    hideArenaLoading();
                    document.getElementById('game-arena-modal')?.classList.add('hidden');
                    setStakeErr(error?.message || 'Could not open your 8-Ball match.');
                })
                .finally(() => {
                    poolTurnOpenInFlight = false;
                    poolTurnOpenStartedAt = 0;
                });
        }

        function subscribePoolTurnNotifications() {
            const client = getSupabaseAuthClient();
            if (!client || !activeUser?.id || activeUser.isGuest || typeof client.channel !== 'function') return;
            if (poolTurnNotificationsChannel) {
                try { client.removeChannel(poolTurnNotificationsChannel); } catch (error) {
                    console.warn('Could not replace the pool-turn notification channel:', error);
                }
            }
            poolTurnNotificationsChannel = client.channel('pool-turn-notifications:' + activeUser.id)
                .on('postgres_changes', {
                    event: 'INSERT', schema: 'public', table: 'player_notifications',
                    filter: 'user_id=eq.' + activeUser.id
                }, payload => {
                    const row = payload.new || {};
                    if (!isPoolTurnNotification(row) && !isPoolDeadlineNotification(row)) return;
                    void loadDuelNotifications().catch(error => {
                        console.error('Could not refresh match notifications:', error);
                    });
                    if (isPoolTurnNotification(row)) renderActiveChallenges();
                })
                .subscribe(status => {
                    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                        console.warn('Pool-turn notifications realtime status:', status);
                    }
                });
        }

        async function loadDuelNotifications() {
            if (!activeUser?.id || activeUser.isGuest) {
                remoteDuelNotifications = [];
                renderNotifications();
                return;
            }
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('The notification service is unavailable.');
            const { data, error } = await client
                .from('player_notifications')
                .select('id, challenge_id, source_challenge_id, kind, title, body, created_at, read_at')
                .eq('user_id', activeUser.id)
                .order('created_at', { ascending: false })
                .limit(50);
            if (error) throw error;
            let currentNotifications;
            try {
                currentNotifications = await keepCurrentPoolTurnNotifications(data || []);
            } catch (validationError) {
                console.warn('Could not validate pending pool-turn notifications:', validationError);
                currentNotifications = (data || []).filter(notification => !isPoolTurnNotification(notification));
            }
            remoteDuelNotifications = currentNotifications.map(notification => ({
                id: `server-${notification.id}`,
                serverId: notification.id,
                eventKey: `${notification.kind}:${notification.source_challenge_id}`,
                challengeId: notification.challenge_id,
                title: notification.title,
                desc: notification.body,
                time: notification.created_at ? new Date(notification.created_at).toLocaleString() : 'Recent',
                timestamp: notification.created_at ? new Date(notification.created_at).getTime() : Date.now(),
                icon: notification.kind === 'pool_turn_ready' ? 'fa-bullseye'
                    : notification.kind.includes('loss') ? 'fa-circle-xmark'
                    : notification.kind.includes('win') ? 'fa-trophy' : 'fa-swords',
                tone: notification.kind === 'pool_turn_ready' ? 'text-emerald-300 bg-emerald-400/20'
                    : notification.kind.includes('loss') ? 'text-rose-400 bg-rose-400/20'
                    : notification.kind.includes('win') ? 'text-amber-400 bg-amber-400/20'
                    : 'text-cyan-400 bg-cyan-400/20',
                read: Boolean(notification.read_at)
            }));
            renderNotifications();
            updateNotificationBadge();
        }

        async function markAllNotificationsRead() {
            const notifs = getStoredNotifications().map(n => ({ ...n, read: true }));
            saveStoredNotifications(notifs);
            const unreadServerIds = remoteDuelNotifications
                .filter(notification => !notification.read)
                .map(notification => notification.serverId);
            if (unreadServerIds.length && activeUser?.id && !activeUser.isGuest) {
                const client = getSupabaseAuthClient();
                if (!client) {
                    const status = document.getElementById('notifications-sync-status');
                    if (status) status.textContent = 'The notification service is unavailable.';
                    return;
                }
                const { error } = await client
                    .from('player_notifications')
                    .update({ read_at: new Date().toISOString() })
                    .eq('user_id', activeUser.id)
                    .in('id', unreadServerIds);
                if (error) {
                    const status = document.getElementById('notifications-sync-status');
                    if (status) status.textContent = error.message || 'Could not mark server notifications as read.';
                    return;
                }
                remoteDuelNotifications = remoteDuelNotifications.map(notification => ({
                    ...notification,
                    read: true
                }));
            }
            const status = document.getElementById('notifications-sync-status');
            if (status) status.textContent = '';
            renderNotifications();
            updateNotificationBadge();
        }

        function renderNotifications() {
            const list = document.getElementById('notifications-list');
            if (!list) return;
            const localNotifications = getStoredNotifications();
            const serverEventKeys = new Set(remoteDuelNotifications.map(notification => notification.eventKey));
            const notifs = [...remoteDuelNotifications,
                ...localNotifications.filter(notification => !serverEventKeys.has(notification.eventKey))]
                .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
            list.innerHTML = notifs.map(n => {
                const tone = n.tone || (n.type === 'warning'
                    ? 'text-amber-400 bg-amber-400/20'
                    : 'text-cyan-400 bg-cyan-400/20');
                const icon = n.icon || (n.type === 'warning' ? 'fa-triangle-exclamation' : 'fa-bell');
                const time = n.time || n.timeLabel || (n.timestamp ? new Date(n.timestamp).toLocaleString() : 'Recent');
                const isPoolTurn = n.eventKey?.startsWith('pool_turn_ready:');
                const challengeAction = /^[0-9a-f-]{36}$/i.test(n.challengeId || '')
                    ? `<button type="button" onclick="openDuelFromNotification('${n.challengeId}', ${isPoolTurn})" class="mt-2 rounded-lg ${isPoolTurn ? 'bg-emerald-400/20 text-emerald-200' : 'bg-cyan-500/20 text-cyan-200'} px-3 py-1.5 text-[10px] font-bold">${isPoolTurn ? 'Your Turn! · Open 8-Ball' : 'Open challenge'}</button>`
                    : '';
                return `
                <div class="app-row p-3.5 flex items-start gap-3 rounded-2xl border ${n.read ? 'border-white/5 opacity-60' : 'border-white/10 bg-white/5'}">
                    <div class="w-9 h-9 rounded-xl ${tone} flex items-center justify-center shrink-0 text-sm">
                        <i class="fa-solid ${icon}"></i>
                    </div>
                    <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between">
                            <p class="text-xs font-bold text-white truncate">${n.title}</p>
                            <span class="text-[9px] text-slate-500">${time}</span>
                        </div>
                        <p class="text-[11px] text-slate-300 mt-0.5 leading-4">${n.desc || n.body || ''}</p>
                        ${challengeAction}
                    </div>
                </div>
            `;
            }).join('');
            updateNotificationBadge();
        }

        // ── 24/7 SUPPORT MODAL ───────────────────────────────────────────────
        function openSupportModal() {
            document.getElementById('support-modal')?.classList.remove('hidden');
        }

        function closeSupportModal() {
            document.getElementById('support-modal')?.classList.add('hidden');
        }

        // ── RECENT ACTIVITY EXPLORER & RECEIPTS ──────────────────────────────
        let currentActivityFilter = 'all';

        function getAllActivities() {
            const txs = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]').map(tx => ({
                id: tx.reference || ('TX-' + Math.random().toString(36).slice(2, 8).toUpperCase()),
                kind: 'transaction',
                title: tx.title || 'Transaction',
                detail: tx.detail || '',
                amount: tx.amount ? `₦${Number(tx.amount).toLocaleString()}` : '',
                type: tx.type || 'info',
                timestamp: tx.detail || 'Recent',
                icon: tx.type === 'deposit' ? 'fa-arrow-down-left' : (tx.type === 'stake' ? 'fa-gamepad' : 'fa-receipt'),
                color: tx.type === 'deposit' ? 'text-emerald-400 bg-emerald-400/20' : (tx.type === 'stake' ? 'text-amber-400 bg-amber-400/20' : 'text-cyan-400 bg-cyan-400/20')
            }));

            const duels = (cachedStakeChallengeHistory || [])
                .filter(item => item.outcome || item.isWaitingForOpponent)
                .map(item => {
                    const stake = Math.max(0, Number(item.stake) || 0);
                    const payout = Number(item.payout) > 0 ? Number(item.payout) : Math.floor(stake * 1.8);
                    const badgeText = item.outcome || 'WAITING FOR OPPONENT';
                    const badgeClass = item.outcome === 'WON'
                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                        : item.outcome === 'LOST'
                            ? 'border-rose-400/40 bg-rose-500/15 text-rose-300'
                            : item.outcome === 'DRAW'
                                ? 'border-slate-400/30 bg-slate-500/15 text-slate-200'
                                : 'border-cyan-400/30 bg-cyan-500/15 text-cyan-200';
                    const netText = item.outcome === 'WON'
                        ? `+₦${Math.max(0, payout - stake).toLocaleString()}`
                        : item.outcome === 'LOST'
                            ? `-₦${stake.toLocaleString()}`
                            : item.outcome === 'DRAW'
                                ? '₦0 (Refunded)'
                                : `₦${stake.toLocaleString()} staked`;
                    const ts = item.settledAt || item.createdAt;
                    const scorePart = item.score != null
                        ? `${Number(item.score).toLocaleString()}${item.opponentScore != null ? ` vs ${Number(item.opponentScore).toLocaleString()}` : ''} pts · `
                        : '';
                    return {
                        id: `DUEL-${item.id}`,
                        kind: 'match',
                        title: `${item.gameTitle} vs ${item.opponentName || 'Opponent'}`,
                        detail: `${scorePart}${item.summary || `₦${stake.toLocaleString()} stake`}`,
                        amount: netText,
                        badge: badgeText,
                        badgeClass,
                        type: item.outcome ? item.outcome.toLowerCase() : 'waiting',
                        timestamp: ts ? new Date(ts).toLocaleString() : 'Recent',
                        sortTime: ts ? Date.parse(ts) || 0 : 0,
                        icon: item.outcome === 'WON' ? 'fa-trophy' : item.outcome === 'LOST' ? 'fa-skull' : item.outcome === 'DRAW' ? 'fa-handshake' : 'fa-hourglass-half',
                        color: item.outcome === 'WON'
                            ? 'text-emerald-300 bg-emerald-400/20'
                            : item.outcome === 'LOST'
                                ? 'text-rose-300 bg-rose-400/20'
                                : item.outcome === 'DRAW'
                                    ? 'text-slate-200 bg-slate-400/20'
                                    : 'text-cyan-300 bg-cyan-400/20'
                    };
                });

            const practice = readPracticeScores().map(ps => ({
                id: 'PS-' + (ps.completedAt ? new Date(ps.completedAt).getTime() : Math.random().toString(36).slice(2, 8).toUpperCase()),
                kind: 'match',
                title: `${ps.game || 'Arcade'} Score Run`,
                detail: `${(ps.score || 0).toLocaleString()} pts · ${ps.mode || 'Practice'}`,
                amount: `${(ps.score || 0).toLocaleString()} pts`,
                badge: '',
                badgeClass: '',
                type: 'match',
                timestamp: ps.completedAt ? new Date(ps.completedAt).toLocaleString() : 'Recent',
                sortTime: ps.completedAt ? Date.parse(ps.completedAt) || 0 : 0,
                icon: 'fa-trophy',
                color: 'text-fuchsia-400 bg-fuchsia-400/20'
            }));

            return [...duels, ...txs, ...practice].sort((a, b) => (b.sortTime || 0) - (a.sortTime || 0));
        }

        function openActivityDetailsModal(filter = 'all') {
            const modal = document.getElementById('activity-details-modal');
            if (modal) modal.classList.remove('hidden');
            if (!cachedStakeChallengeHistory.length) renderActiveChallenges();
            setActivityFilter(filter);
        }

        function closeActivityDetailsModal() {
            document.getElementById('activity-details-modal')?.classList.add('hidden');
        }

        function setActivityFilter(filter) {
            currentActivityFilter = filter;
            ['all', 'transactions', 'games'].forEach(tab => {
                const btn = document.getElementById(`act-tab-${tab}`);
                if (btn) {
                    const isActive = tab === filter;
                    btn.className = isActive
                        ? 'py-2 rounded-xl text-xs font-bold transition bg-brandPurple text-white'
                        : 'py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white transition';
                }
            });
            renderActivityList(filter);
        }

        function renderActivityList(filter) {
            const list = document.getElementById('activity-details-list') || document.getElementById('activity-items-list');
            if (!list) return;
            let items = getAllActivities();
            if (filter === 'transactions') items = items.filter(i => i.kind === 'transaction');
            else if (filter === 'games') items = items.filter(i => i.kind === 'match');

            if (!items.length) {
                list.innerHTML = '<p class="text-center py-8 text-xs text-slate-500">No activity recorded yet.</p>';
                return;
            }

            list.innerHTML = items.map(item => {
                const jsonStr = encodeURIComponent(JSON.stringify(item));
                return `
                    <div onclick="openActivityReceiptFromParam('${jsonStr}')" class="app-row p-3.5 flex items-center justify-between gap-2 rounded-2xl hover:border-cyan-400/50 cursor-pointer transition group">
                        <div class="flex items-center gap-3 min-w-0">
                            <div class="w-10 h-10 rounded-xl ${item.color} flex items-center justify-center shrink-0 text-sm">
                                <i class="fa-solid ${item.icon}"></i>
                            </div>
                            <div class="min-w-0 text-left">
                                <div class="flex items-center gap-1.5 min-w-0">
                                    <p class="text-xs font-bold text-white group-hover:text-cyan-300 transition truncate">${escapeFeedAttribute(item.title)}</p>
                                    ${item.badge ? `<span class="shrink-0 inline-flex items-center rounded-full border px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wide ${item.badgeClass}">${escapeFeedAttribute(item.badge)}</span>` : ''}
                                </div>
                                <p class="text-[10px] text-slate-400 truncate">${escapeFeedAttribute(item.detail)}</p>
                            </div>
                        </div>
                        <div class="text-right shrink-0">
                            <p class="text-xs font-extrabold text-white">${escapeFeedAttribute(item.amount)}</p>
                            <span class="text-[9px] text-slate-500 flex items-center justify-end gap-1">Details <i class="fa-solid fa-chevron-right text-[8px]"></i></span>
                        </div>
                    </div>
                `;
            }).join('');
        }

        function openActivityReceiptFromParam(encodedStr) {
            try {
                const data = JSON.parse(decodeURIComponent(encodedStr));
                openActivityReceiptModal(data);
            } catch(e) {}
        }

        function openActivityReceiptModal(data) {
            const modal = document.getElementById('activity-receipt-modal');
            if (!modal) return;
            const titleEl = document.getElementById('receipt-title');
            const amtEl = document.getElementById('receipt-amount');
            const typeEl = document.getElementById('receipt-type');
            const statusEl = document.getElementById('receipt-status');
            const timeEl = document.getElementById('receipt-timestamp') || document.getElementById('receipt-date');
            const refEl = document.getElementById('receipt-reference') || document.getElementById('receipt-ref');

            if (titleEl) titleEl.textContent = data.title;
            if (amtEl) amtEl.textContent = data.amount || '0';
            if (typeEl) typeEl.textContent = data.kind ? data.kind.toUpperCase() : 'ACTIVITY';
            if (statusEl) statusEl.textContent = data.badge || 'COMPLETED';
            if (timeEl) timeEl.textContent = data.timestamp;
            if (refEl) refEl.textContent = data.id || 'N/A';

            modal.classList.remove('hidden');
        }

        function closeActivityReceiptModal() {
            document.getElementById('activity-receipt-modal')?.classList.add('hidden');
        }

        function renderProfileRecentActivity() {
            const container = document.getElementById('profile-recent-activity-preview');
            if (!container) return;
            const items = getAllActivities().slice(0, 3);
            if (!items.length) {
                container.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">No recent activity yet. Play a trial to see your log!</p>';
                return;
            }
            container.innerHTML = items.map(item => {
                const jsonStr = encodeURIComponent(JSON.stringify(item));
                return `
                    <div onclick="openActivityReceiptFromParam('${jsonStr}')" class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black/30 border border-white/5 hover:border-cyan-400/40 cursor-pointer transition">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <div class="w-7 h-7 rounded-lg ${item.color} flex items-center justify-center text-xs shrink-0">
                                <i class="fa-solid ${item.icon}"></i>
                            </div>
                            <div class="min-w-0 text-left">
                                <div class="flex items-center gap-1.5 min-w-0">
                                    <p class="text-[11px] font-bold text-white truncate">${escapeFeedAttribute(item.title)}</p>
                                    ${item.badge ? `<span class="shrink-0 inline-flex items-center rounded-full border px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wide ${item.badgeClass}">${escapeFeedAttribute(item.badge)}</span>` : ''}
                                </div>
                                <p class="text-[9px] text-slate-400 truncate">${escapeFeedAttribute(item.timestamp)}</p>
                            </div>
                        </div>
                        <span class="text-xs font-extrabold text-cyan-300 shrink-0 ml-2">${escapeFeedAttribute(item.amount)}</span>
                    </div>
                `;
            }).join('');
        }

        // ── CUSTOM 1v1 FRIEND CHALLENGE ──────────────────────────────────────
        let customChallengeSelectedStake = 1000;
        let customChallengeGameId = '8ball';
        let customChallengeServerChallenge = null;
        let customChallengeInProgress = false;

        function getCustomChallengeStorageKeys(userId = activeUser.id) {
            return {
                active: `oddzone-active-custom-challenge:${userId}`,
                activeList: `oddzone-active-custom-challenges:${userId}`,
                pendingPrefix: `oddzone-pending-custom-challenge:${userId}:`
            };
        }

        function getStoredCustomChallengeIds(keys) {
            let ids = [];
            try {
                const stored = JSON.parse(localStorage.getItem(keys.activeList) || '[]');
                if (Array.isArray(stored)) ids = stored.map(String).filter(Boolean);
            } catch (error) {
                console.warn('Could not read saved custom challenges:', error);
            }
            const legacyId = localStorage.getItem(keys.active);
            if (legacyId && !ids.includes(legacyId)) ids.push(legacyId);
            return ids;
        }

        function rememberCustomChallenge(keys, challengeId) {
            const ids = getStoredCustomChallengeIds(keys);
            if (!ids.includes(String(challengeId))) ids.push(String(challengeId));
            localStorage.setItem(keys.activeList, JSON.stringify(ids));
            localStorage.setItem(keys.active, String(challengeId));
        }

        function forgetCustomChallenge(challengeId, userId = activeUser.id) {
            if (!userId || !challengeId) return;
            const keys = getCustomChallengeStorageKeys(userId);
            const ids = getStoredCustomChallengeIds(keys).filter(id => id !== String(challengeId));
            if (ids.length) {
                localStorage.setItem(keys.activeList, JSON.stringify(ids));
                if (localStorage.getItem(keys.active) === String(challengeId)) {
                    localStorage.setItem(keys.active, ids[ids.length - 1]);
                }
            } else {
                localStorage.removeItem(keys.activeList);
                localStorage.removeItem(keys.active);
            }
            if (customChallengeServerChallenge?.id === String(challengeId)) {
                customChallengeServerChallenge = null;
            }
        }

        function openCreateChallengeModal() {
            const modal = document.getElementById('custom-challenge-modal');
            if (modal) modal.classList.remove('hidden');
            populateCustomChallengeGames();
            selectCustomChallengeStake(customChallengeServerChallenge?.stake || 1000);
            const status = document.getElementById('custom-challenge-status');
            if (status) status.textContent = '';
        }

        function closeCreateChallengeModal() {
            document.getElementById('custom-challenge-modal')?.classList.add('hidden');
        }

        function populateCustomChallengeGames() {
            const select = document.getElementById('custom-challenge-game-select');
            if (!select) return;
            select.innerHTML = GAME_CATALOG.filter(game => game.supportsStake !== false)
                .map(g => `<option value="${g.id}">${g.title} (${g.category})</option>`).join('');
            if (customChallengeServerChallenge?.gameId) {
                select.value = customChallengeServerChallenge.gameId;
            } else if (selectedGameId) {
                select.value = selectedGameId;
            }
            customChallengeGameId = select.value;
            select.onchange = (e) => {
                customChallengeGameId = e.target.value;
                updateCustomChallengeLink();
            };
        }

        function selectCustomChallengeStake(amount) {
            const input = document.getElementById('custom-challenge-stake-input');
            const stake = Number(amount);
            const valid = isValidStakeAmount(stake);
            customChallengeSelectedStake = valid ? stake : NaN;
            if (input && input.value !== String(amount)) input.value = amount;
            const payout = valid ? Math.floor(stake * 2 * (1 - RAKE_PERCENT / 100)) : 0;
            const payoutEl = document.getElementById('custom-challenge-payout');
            if (payoutEl) payoutEl.textContent = valid ? payout.toLocaleString() : '—';

            const status = document.getElementById('custom-challenge-status');
            if (status) {
                if (!valid) {
                    setCustomChallengeStatus(`Enter a whole-naira amount from ₦${MIN_STAKE.toLocaleString()} to ₦${MAX_STAKE.toLocaleString()}.`);
                } else {
                    status.textContent = '';
                    status.classList.remove('text-rose-300');
                }
            }
            updateCustomChallengeLink();
        }

        function buildChallengePayload() {
            const challenge = customChallengeServerChallenge;
            if (!challenge || challenge.gameId !== customChallengeGameId
                || challenge.stake !== customChallengeSelectedStake) return null;
            const game = GAME_CATALOG.find(g => g.id === challenge.gameId);
            if (!game) return null;
            return {
                id: challenge.id,
                challengeId: challenge.id,
                hostName: activeUser.name || 'A Gamer',
                gameId: game.id,
                gameTitle: game.title,
                stake: challenge.stake,
                payout: challenge.payou
            };
        }

        function encodeChallengePayload(payload) {
            const bytes = new TextEncoder().encode(JSON.stringify(payload));
            let binary = '';
            for (let offset = 0; offset < bytes.length; offset += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
            }
            return btoa(binary);
        }

        function decodeChallengePayload(encoded) {
            const binary = atob(decodeURIComponent(encoded));
            const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
            return JSON.parse(new TextDecoder().decode(bytes));
        }

        function getChallengeUrl(payload) {
            const origin = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : window.location.href.split('?')[0];
            const path = window.location.pathname || '';
            const encoded = encodeURIComponent(encodeChallengePayload(payload));
            return `${origin}${path}?challenge=${encoded}`;
        }

        function updateCustomChallengeLink() {
            const input = document.getElementById('custom-challenge-link-input');
            if (!input) return;
            const payload = buildChallengePayload();
            input.value = payload ? getChallengeUrl(payload) : '';
        }

        function setCustomChallengeStatus(message, isError = true) {
            const status = document.getElementById('custom-challenge-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-emerald-300', !isError);
        }

        async function ensureCustomChallengeOpened() {
            if (customChallengeInProgress) throw new Error('Your challenge request is already being processed.');
            if (activeUser.isGuest || !activeUser.id) throw new Error('Please log in to create a real-money challenge.');

            const storageKeys = getCustomChallengeStorageKeys();
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server. Check your connection and try again.');

            const gameId = customChallengeGameId;
            const stake = customChallengeSelectedStake;
            const pendingKey = `${storageKeys.pendingPrefix}${encodeURIComponent(gameId)}:${stake}`;
            customChallengeGameId = gameId;
            const gameSelect = document.getElementById('custom-challenge-game-select');
            if (gameSelect) gameSelect.value = gameId;

            const storedChallengeIds = getStoredCustomChallengeIds(storageKeys);
            if (storedChallengeIds.length) {
                const { data, error } = await client
                    .from('stake_challenges')
                    .select('id, game_id, stake, payout, status, settled_at, refund_amount, opponent_id')
                    .in('id', storedChallengeIds)
                    .eq('user_id', activeUser.id)
                    .order('created_at', { ascending: false });
                if (error) throw error;
                const activeChallenges = (data || []).filter(challenge =>
                    !challenge.settled_at
                    && challenge.status !== 'cancelled'
                    && challenge.refund_amount == null
                );
                const existing = activeChallenges.find(challenge =>
                    challenge.game_id === gameId
                    && Number(challenge.stake) === stake
                    && !challenge.opponent_id
                );
                const activeIds = activeChallenges.map(challenge => String(challenge.id));
                if (activeIds.length) {
                    localStorage.setItem(storageKeys.activeList, JSON.stringify(activeIds));
                    const currentActiveId = localStorage.getItem(storageKeys.active);
                    if (!activeIds.includes(currentActiveId)) {
                        localStorage.setItem(storageKeys.active, activeIds[0]);
                    }
                } else {
                    localStorage.removeItem(storageKeys.activeList);
                    localStorage.removeItem(storageKeys.active);
                }
                if (existing) {
                    const saved = {
                        id: String(existing.id),
                        gameId: existing.game_id,
                        stake: Number(existing.stake),
                        payout: Number(existing.payout),
                        opponentId: existing.opponent_id || null
                    };
                    customChallengeServerChallenge = saved;
                    localStorage.setItem(storageKeys.active, saved.id);
                    const { error: queueError } = await runWithFreshSupabaseSession(client, () => client.rpc('claim_duel_opponent', {
                        p_challenge_id: saved.id
                    }));
                    if (queueError) throw queueError;
                    if (typeof window.loadPendingBets === 'function') window.loadPendingBets();
                    await refreshWalletFromServer();
                    return saved;
                }
            }

            if (!isValidStakeAmount(stake)) {
                throw new Error(`Enter a whole-naira stake from ₦${MIN_STAKE.toLocaleString()} to ₦${MAX_STAKE.toLocaleString()}.`);
            }
            if (!GAME_CATALOG.some(game => game.id === gameId && game.supportsStake !== false)) {
                throw new Error('Stake challenges are not available for this game.');
            }
            const game = GAME_CATALOG.find(candidate => candidate.id === gameId);
            if (!confirm(`Create a ${game.title} challenge for ₦${stake.toLocaleString()}? This will debit and lock your stake.`)) {
                return null;
            }

            customChallengeInProgress = true;
            try {
                const request = getOrCreateStakeOpenRequest(pendingKey, gameId, stake);
                const { data, error } = await runWithFreshSupabaseSession(client, () => client.rpc('open_duel_once', {
                    p_game_id: gameId,
                    p_stake: stake,
                    p_request_id: request.requestId
                }));
                if (error) throw error;

                const balance = Number(data?.balance);
                const payout = Number(data?.payout);
                const confirmedStake = Number(data?.stake);
                const confirmedGameId = String(data?.game_id || '');
                if (!data?.challenge_id || !Number.isFinite(balance) || !Number.isFinite(payout)
                    || confirmedStake !== stake || confirmedGameId !== gameId) {
                    throw new Error('The server did not return a complete challenge confirmation. Retry to safely check its status.');
                }

                const opened = {
                    id: String(data.challenge_id),
                    gameId: confirmedGameId,
                    stake: confirmedStake,
                    payout,
                    opponentId: data.opponent_id || null
                };
                rememberCustomChallenge(storageKeys, opened.id);
                localStorage.removeItem(pendingKey);
                customChallengeServerChallenge = opened;
                await refreshWalletFromServer();
                updateCustomChallengeLink();
                renderActiveChallenges();

                const { error: claimError } = await runWithFreshSupabaseSession(client, () => client.rpc('claim_duel_opponent', {
                    p_challenge_id: opened.id
                }));
                if (claimError) {
                    throw new Error(`Challenge was created but could not be published to Open 1v1 Challenges: ${claimError.message}`);
                }
                if (typeof window.loadPendingBets === 'function') await window.loadPendingBets();
                return opened;
            } finally {
                customChallengeInProgress = false;
            }
        }

        async function copyCustomChallengeLink() {
            const input = document.getElementById('custom-challenge-link-input');
            if (!input) return;
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge) return;
                const payload = buildChallengePayload();
                input.value = getChallengeUrl(payload);
                try {
                    await navigator.clipboard.writeText(input.value);
                } catch (clipboardError) {
                    input.focus();
                    input.select();
                    if (!document.execCommand('copy')) throw clipboardError;
                }
                const btnText = document.getElementById('custom-copy-btn-text');
                if (btnText) {
                    btnText.textContent = 'Copied!';
                    setTimeout(() => { if (btnText) btnText.textContent = 'Copy'; }, 2500);
                }
                setCustomChallengeStatus('Challenge created. Your stake is locked while it waits for an opponent.', false);
            } catch (error) {
                setCustomChallengeStatus(error?.message || 'Could not create or copy the challenge link.');
                console.warn('Could not copy challenge link:', error);
            }
        }

        async function shareChallengeWhatsApp() {
            const input = document.getElementById('custom-challenge-link-input');
            const popup = window.open('about:blank', '_blank');
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge || !input) {
                    popup?.close();
                    return;
                }
                const link = getChallengeUrl(buildChallengePayload());
                input.value = link;
                const game = GAME_CATALOG.find(g => g.id === challenge.gameId)?.title || 'OddZone';
                const text = encodeURIComponent(`🎮 I challenge you to a 2-minute 1v1 duel on ${game}! Stake: ₦${challenge.stake.toLocaleString()}. Click the link to accept and play: ${link}`);
                const shareUrl = `https://wa.me/?text=${text}`;
                if (popup) {
                    popup.location.assign(shareUrl);
                    setCustomChallengeStatus('Challenge created. Your stake is locked while it waits for an opponent.', false);
                } else {
                    setCustomChallengeStatus('Popup blocked. Copy the challenge link instead.');
                }
            } catch (error) {
                popup?.close();
                setCustomChallengeStatus(error?.message || 'Could not create the challenge link.');
            }
        }

        async function shareChallengeTelegram() {
            const input = document.getElementById('custom-challenge-link-input');
            const popup = window.open('about:blank', '_blank');
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge || !input) {
                    popup?.close();
                    return;
                }
                const link = getChallengeUrl(buildChallengePayload());
                input.value = link;
                const game = GAME_CATALOG.find(g => g.id === challenge.gameId)?.title || 'OddZone';
                const text = encodeURIComponent(`🎮 I challenge you to a 2-minute 1v1 duel on ${game}! Stake: ₦${challenge.stake.toLocaleString()}.`);
                const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${text}`;
                if (popup) {
                    popup.location.assign(shareUrl);
                    setCustomChallengeStatus('Challenge created. Your stake is locked while it waits for an opponent.', false);
                } else {
                    setCustomChallengeStatus('Popup blocked. Copy the challenge link instead.');
                }
            } catch (error) {
                popup?.close();
                setCustomChallengeStatus(error?.message || 'Could not create the challenge link.');
            }
        }

        async function startHostChallengeRun() {
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge) return;
                const game = GAME_CATALOG.find(candidate => candidate.id === challenge.gameId);
                selectedGameId = challenge.gameId;
                selectedGameTitle = game?.title || challenge.gameId;
                selectedGameUrl = game?.path || '';
                selectStakeAmount(challenge.stake);
                activeStakeChallenge = {
                    id: challenge.id,
                    gameId: challenge.gameId,
                    gameTitle: selectedGameTitle,
                    stake: challenge.stake,
                    payout: challenge.payout,
                    status: 'queued',
                    opponentId: challenge.opponentId
                };
                closeCreateChallengeModal();
                beginDuelSearch(activeStakeChallenge);
            } catch (error) {
                setCustomChallengeStatus(error?.message || 'Could not start the challenge.');
            }
        }

        let pendingAcceptedChallenge = null;

        function isChallengeUnavailableError(error) {
            return /challenge.*(?:no longer available|just accepted|already accepted|not available|inactive)|(?:no longer available|just accepted).*challenge/i
                .test(String(error?.message || error || ''));
        }

        async function showChallengeAcceptance(challengeId) {
            if (!challengeId) throw new Error('This invite has no server-backed challenge. Ask the host to create a new challenge.');
            const client = getSupabaseAuthClient();
            if (!client) throw new Error('Could not reach the server to verify this challenge.');
            const { data, error } = await client.rpc('get_duel_challenge', {
                p_challenge_id: String(challengeId)
            });
            if (error) throw error;
            if (!data || !['playing', 'queued'].includes(data.status)
                || data.settled_at || data.refund_amount != null || data.opponent_id) {
                if (typeof window.loadPendingBets === 'function') {
                    window.loadPendingBets('That challenge was already accepted or closed. The list is up to date.');
                }
                throw new Error('That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.');
            }
            if (data.user_id === activeUser.id) throw new Error('You cannot accept your own challenge.');

            const game = GAME_CATALOG.find(candidate => candidate.id === data.game_id);
            if (!game) throw new Error('This challenge uses a game that is not available in this app.');
            const host = await fetchOpponentProfile(data.user_id);
            pendingAcceptedChallenge = {
                challengeId: String(data.id),
                hostName: host.name,
                gameId: data.game_id,
                gameTitle: game.title,
                stake: Number(data.stake),
                payout: Number(data.payout)
            };

            const hostEl = document.getElementById('accept-host-name');
            const gameEl = document.getElementById('accept-game-title');
            const stakeEl = document.getElementById('accept-stake-amount');
            const payoutEl = document.getElementById('accept-payout-amount');
            const errEl = document.getElementById('accept-challenge-err');
            const modal = document.getElementById('custom-challenge-accept-modal');
            if (hostEl) hostEl.textContent = pendingAcceptedChallenge.hostName;
            if (gameEl) gameEl.textContent = pendingAcceptedChallenge.gameTitle;
            if (stakeEl) stakeEl.textContent = `₦${pendingAcceptedChallenge.stake.toLocaleString()}`;
            if (payoutEl) payoutEl.textContent = `₦${pendingAcceptedChallenge.payout.toLocaleString()}`;
            if (errEl) errEl.textContent = '';
            if (modal) modal.classList.remove('hidden');
        }

        async function checkUrlForCustomChallenge() {
            try {
                const params = new URLSearchParams(window.location.search);
                const rawParam = params.get('challenge');
                if (!rawParam) return;
                const payload = decodeChallengePayload(rawParam);
                await showChallengeAcceptance(payload?.challengeId);
            } catch (e) {
                console.warn('Custom challenge URL parse error:', e);
                const errEl = document.getElementById('accept-challenge-err');
                const modal = document.getElementById('custom-challenge-accept-modal');
                const unavailable = isChallengeUnavailableError(e);
                if (errEl) errEl.textContent = unavailable
                    ? 'That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.'
                    : e?.message || 'Could not verify this challenge.';
                if (modal) modal.classList.remove('hidden');
                if (unavailable && typeof window.loadPendingBets === 'function') window.loadPendingBets();
            }
        }

        function closeAcceptChallengeModal() {
            document.getElementById('custom-challenge-accept-modal')?.classList.add('hidden');
            pendingAcceptedChallenge = null;
        }

        async function confirmAcceptCustomChallenge() {
            if (!pendingAcceptedChallenge) return;
            const errEl = document.getElementById('accept-challenge-err');
            if (errEl) errEl.textContent = '';

            if (activeUser.isGuest || !activeUser.id) {
                if (errEl) errEl.textContent = 'Please log in to accept this stake match.';
                return;
            }
            try {
                await acceptStakeChallenge(pendingAcceptedChallenge.challengeId);
                closeAcceptChallengeModal();
            } catch (error) {
                console.warn('Challenge acceptance failed:', error);
                if (isChallengeUnavailableError(error)) {
                    closeAcceptChallengeModal();
                    if (typeof window.loadPendingBets === 'function') {
                        await window.loadPendingBets('That challenge was already accepted or closed. The list is up to date.');
                    }
                    return;
                }
                if (errEl) errEl.textContent = error?.message || 'Could not accept this challenge. Retry to safely check its status.';
            }
        }



        // ── PROFILE PHOTO UPLOAD & AVATAR SYSTEM ────────────────────────────
        function handleProfilePhotoUpload(event) {
            const file = event.target.files?.[0];
            if (!file) return;
            // Reset input so same file can be picked again
            event.target.value = '';
            if (!file.type.startsWith('image/')) {
                alert('Please select a valid image file.');
                return;
            }
            // Read & compress to avoid localStorage freeze
            const reader = new FileReader();
            reader.onload = function(ev) {
                const img = new Image();
                img.onload = async function() {
                    try {
                        // Resize to max 200×200 for avatar storage
                        const MAX_SIZE = 200;
                        const canvas = document.createElement('canvas');
                        const ratio = Math.min(MAX_SIZE / img.width, MAX_SIZE / img.height);
                        canvas.width  = Math.round(img.width  * ratio);
                        canvas.height = Math.round(img.height * ratio);
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
                        const photoKey = profilePhotoStorageKey();
                        try {
                            localStorage.setItem(photoKey, compressedDataUrl);
                        } catch (storageErr) {
                            // localStorage full — store in sessionStorage as fallback
                            sessionStorage.setItem(photoKey, compressedDataUrl);
                        }
                        activeUser.photo = compressedDataUrl;
                        saveCurrentUserSession(activeUser);
                        const client = getSupabaseAuthClient();
                        if (client && activeUser.id) {
                            const { error } = await client.from('profiles')
                                .update({ avatar_url: compressedDataUrl })
                                .eq('id', activeUser.id);
                            if (error) {
                                console.warn('Could not sync profile photo to the account:', error);
                                alert('Your photo was saved on this device, but could not sync to your account. Check your connection and try again.');
                            }
                        }
                        updateUserAvatarsUI();
                        renderHomeFeed();
                    } catch (err) {
                        console.warn('Profile photo processing error:', err);
                        alert('Could not process image. Please try a different photo.');
                    }
                };
                img.onerror = function() { alert('Could not load the selected image. Please try another.'); };
                img.src = ev.target.result;
            };
            reader.onerror = function() { alert('Could not read the file. Please try again.'); };
            reader.readAsDataURL(file);
        }


        function updateUserAvatarsUI() {
            const photo = getProfilePhoto();
            const initials = (activeUser.name || 'OZ').substring(0, 2).toUpperCase();

            const profileInitial = document.getElementById('profile-initial');
            if (profileInitial) {
                if (photo) {
                    profileInitial.style.backgroundImage = `url("${photo}")`;
                    profileInitial.innerHTML = '';
                } else {
                    profileInitial.style.backgroundImage = 'none';
                    profileInitial.innerHTML = `<span>${initials}</span>`;
                }
            }

            const topInitial = document.getElementById('user-avatar-initial');
            if (topInitial) {
                if (photo) {
                    topInitial.style.backgroundImage = `url("${photo}")`;
                    topInitial.style.backgroundSize = 'cover';
                    topInitial.style.backgroundPosition = 'center';
                    topInitial.textContent = '';
                } else {
                    topInitial.style.backgroundImage = 'none';
                    topInitial.textContent = initials;
                }
            }

            document.querySelectorAll('.feed-user-avatar-current').forEach(el => {
                if (photo) {
                    el.style.backgroundImage = `url("${photo}")`;
                    el.textContent = '';
                } else {
                    el.style.backgroundImage = 'none';
                    el.textContent = initials;
                }
            });
        }

        // ── DYNAMIC PLAYER LEVEL SYSTEM (LVL 1 - 12) ─────────────────────────
        const LEVEL_TIERS = [
            { level: 1, title: 'Arena Rookie', minXp: 0, maxXp: 500 },
            { level: 2, title: 'Challenger', minXp: 501, maxXp: 1200 },
            { level: 3, title: 'Contender', minXp: 1201, maxXp: 2200 },
            { level: 4, title: 'Fighter', minXp: 2201, maxXp: 3500 },
            { level: 5, title: 'Arena Veteran', minXp: 3501, maxXp: 5200 },
            { level: 6, title: 'Arena Duelist', minXp: 5201, maxXp: 7500 },
            { level: 7, title: 'Elite Duelist', minXp: 7501, maxXp: 10500 },
            { level: 8, title: 'Arena Master', minXp: 10501, maxXp: 14500 },
            { level: 9, title: 'Grandmaster', minXp: 14501, maxXp: 20000 },
            { level: 10, title: 'Arena Champion', minXp: 20001, maxXp: 28000 },
            { level: 11, title: 'Arena Legend', minXp: 28001, maxXp: 40000 },
            { level: 12, title: 'Arena Sovereign', minXp: 40001, maxXp: 60000 }
        ];

        function getUserLevelData(user = activeUser) {
            const scores = readPracticeScores().filter(result =>
                !result.playerEmail || result.playerEmail.toLowerCase() === (user.email || '').toLowerCase()
            );
            const trialsCount = scores.length;
            const highestScore = scores.reduce((max, s) => Math.max(max, Number(s.score || 0)), 0);
            const txs = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
            const winsCount = txs.filter(t => (t.title || '').includes('Win')).length;

            const xp = (trialsCount * 140) + Math.floor(highestScore * 2.2) + (winsCount * 500);

            let tier = LEVEL_TIERS[0];
            for (const t of LEVEL_TIERS) {
                if (xp >= t.minXp) {
                    tier = t;
                }
            }

            const range = Math.max(1, tier.maxXp - tier.minXp);
            const currentInRange = Math.max(0, xp - tier.minXp);
            const pct = Math.min(100, Math.max(10, Math.floor((currentInRange / range) * 100)));

            return {
                level: tier.level,
                title: tier.title,
                xp: xp,
                maxXp: tier.maxXp,
                percent: pct
            };
        }

        function updateProfileLevelUI() {
            const data = getUserLevelData();
            activeUser.level = data.level;
            const badgeEl = document.getElementById('profile-level-badge');
            const titleEl = document.getElementById('profile-rank-title');
            const xpText = document.getElementById('profile-xp-text');
            const xpBar = document.getElementById('profile-xp-bar');

            if (badgeEl) badgeEl.textContent = `LVL ${data.level}`;
            if (titleEl) titleEl.textContent = `${data.title.toUpperCase()} · TIER ${Math.min(12, Math.ceil(data.level / 3))}`;
            if (xpText) xpText.textContent = `${data.xp.toLocaleString()} / ${data.maxXp.toLocaleString()} XP`;
            if (xpBar) xpBar.style.width = `${data.percent}%`;
        }

        // ── LIVE ANONYMOUS WITHDRAWAL TICKER (auto-rotating) ─────────────────
        const ANONYMOUS_WITHDRAWALS = [
            { name: 'E**** O.',    amount: 25000, bank: 'OPay',        time: 'Just now' },
            { name: 'B***** K.',   amount: 15000, bank: 'PalmPay',     time: '20s ago' },
            { name: 'T**** A.',    amount: 40000, bank: 'GTBank',      time: '45s ago' },
            { name: 'A**** S.',    amount: 18500, bank: 'Kuda',        time: '1m ago' },
            { name: 'C****** E.',  amount: 60000, bank: 'Moniepoint',  time: '2m ago' },
            { name: 'I****** B.',  amount: 32000, bank: 'Access Bank', time: '3m ago' },
            { name: 'N**** D.',    amount: 20000, bank: 'Zenith Bank', time: '5m ago' },
            { name: 'F*** Y.',     amount: 12000, bank: 'First Bank',  time: '7m ago' },
            { name: 'K****** M.',  amount: 50000, bank: 'OPay',        time: '9m ago' },
            { name: 'F***** Z.',   amount: 27500, bank: 'PalmPay',     time: '12m ago' },
            { name: 'D**** I.',    amount: 35000, bank: 'UBA',         time: '14m ago' },
            { name: 'O***** A.',   amount: 22000, bank: 'Moniepoint',  time: '17m ago' },
        ];

        let withdrawalTickerIdx = 0;
        let withdrawalTickerInterval = null;

        function maskWithdrawalName(fullName) {
            // Already masked in the array, but apply as-is
            return fullName;
        }

        function renderWithdrawalTicker() {
            const container = document.getElementById('home-withdrawal-ticker');
            if (!container) return;

            function showSlice(startIdx) {
                const slice = [];
                for (let i = 0; i < 3; i++) {
                    slice.push(ANONYMOUS_WITHDRAWALS[(startIdx + i) % ANONYMOUS_WITHDRAWALS.length]);
                }
                container.innerHTML = slice.map((item, sliceI) => `
                    <div class="flex items-center justify-between text-[11px] p-2.5 rounded-xl bg-black/30 border border-emerald-500/10 transition-all duration-500">
                        <div class="flex items-center gap-2">
                            <span class="relative flex h-2 w-2">
                                <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                            </span>
                            <span class="font-bold text-slate-200">${item.name}</span>
                            <span class="text-[10px] text-slate-400">withdrew via ${item.bank}</span>
                        </div>
                        <div class="text-right">
                            <span class="font-extrabold text-emerald-300">₦${item.amount.toLocaleString()}</span>
                            <span class="text-[9px] text-slate-500 ml-1.5">${item.time}</span>
                        </div>
                    </div>
                `).join('');
            }

            showSlice(withdrawalTickerIdx);

            // Clear any existing auto-rotate
            if (withdrawalTickerInterval) clearInterval(withdrawalTickerInterval);
            withdrawalTickerInterval = setInterval(() => {
                withdrawalTickerIdx = (withdrawalTickerIdx + 1) % ANONYMOUS_WITHDRAWALS.length;
                showSlice(withdrawalTickerIdx);
            }, 4000);
        }


        // ── FACEBOOK-STYLE SOCIAL ARENA FEED (FYP) ───────────────────────────
        const LEGACY_DEMO_FEED_POST_IDS = new Set(['post-1', 'post-2', 'post-3', 'post-4']);
        const REMOVED_GAME_IDS = new Set(['star-shooter-3d', 'neon-serpent']);
        const REMOVED_GAME_TITLES = new Set(['star shooter 3d', 'neon serpent']);
        const FEED_LIKES_RESET_KEY = 'oddzone-feed-likes-reset-v1';
        window.getLegacyDemoFeedPostIds = () => Array.from(LEGACY_DEMO_FEED_POST_IDS);

        function isRemovedGameDuelPost(post) {
            if (post?.type !== 'duel') return false;
            const gameId = String(post.gameId || post.game_id || '').toLowerCase();
            const gameTitle = String(post.gameTitle || post.game_title || '').trim().toLowerCase();
            const content = String(post.content || '');
            return REMOVED_GAME_IDS.has(gameId)
                || REMOVED_GAME_TITLES.has(gameTitle)
                || /open 1v1 challenge on (star shooter 3d|neon serpent)\b/i.test(content);
        }

        function getSocialFeedPosts() {
            try {
                const stored = JSON.parse(localStorage.getItem('oddzone-social-feed') || 'null');
                if (!Array.isArray(stored)) return [];
                const posts = stored.filter(post => post
                    && !LEGACY_DEMO_FEED_POST_IDS.has(post.id)
                    && !isRemovedGameDuelPost(post));
                const resetCachedLikes = localStorage.getItem(FEED_LIKES_RESET_KEY) !== '1';
                if (resetCachedLikes) {
                    posts.forEach(post => {
                        post.likes = 0;
                        post.likedByMe = false;
                    });
                    localStorage.setItem(FEED_LIKES_RESET_KEY, '1');
                }
                if (posts.length !== stored.length || resetCachedLikes) saveSocialFeedPosts(posts);
                return posts;
            } catch (e) {}
            return [];
        }

        function saveSocialFeedPosts(posts) {
            localStorage.setItem('oddzone-social-feed', JSON.stringify(posts));
        }

        let feedFollowedUserIds = new Set();
        let feedFollowedForUserId = null;
        let feedPublishInProgress = false;
        const feedLikeInProgress = new Set();
        let feedProfileReturnFocus = null;

        function escapeFeedAttribute(value) {
            return String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/"/g, '&quot;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
        }

        function getFeedProfileModal() {
            let modal = document.getElementById('feed-user-profile-modal');
            if (modal) return modal;
            modal = document.createElement('div');
            modal.id = 'feed-user-profile-modal';
            modal.className = 'fixed inset-0 z-[90] hidden bg-darkBg';
            modal.innerHTML = `
                <section role="dialog" aria-modal="true" aria-labelledby="feed-user-profile-name" class="mx-auto h-full w-full max-w-lg overflow-y-auto bg-cardBg">
                    <header class="sticky top-0 z-10 flex items-center gap-3 border-b border-white/10 bg-[#100c1b]/95 px-4 py-3 backdrop-blur-md">
                        <button type="button" data-profile-close class="flex h-10 items-center gap-2 rounded-xl px-2 text-sm font-bold text-white hover:bg-white/10" aria-label="Back to feed">
                            <i class="fa-solid fa-arrow-left"></i><span>Back</span>
                        </button>
                        <h2 class="text-sm font-extrabold text-white">Player profile</h2>
                    </header>
                    <div class="p-5">
                    <div class="flex items-start justify-between gap-3">
                        <div class="flex min-w-0 items-center gap-3">
                            <div class="h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-pink-500 to-cyan-400 p-0.5">
                                <div class="feed-profile-avatar-fallback flex h-full w-full items-center justify-center overflow-hidden rounded-[14px] bg-[#0c0818] text-sm font-black text-white">OZ</div>
                            </div>
                            <div class="min-w-0">
                                <h2 id="feed-user-profile-name" class="truncate text-base font-extrabold text-white">Player</h2>
                                <p id="feed-user-profile-level" class="mt-0.5 text-[11px] text-slate-400">OddZone player</p>
                            </div>
                        </div>
                    </div>
                    <div class="mt-4 grid grid-cols-2 gap-2">
                        <div class="rounded-xl border border-white/5 bg-black/20 p-3 text-center">
                            <strong id="feed-profile-post-count" class="block text-sm text-white">0</strong>
                            <span class="text-[10px] text-slate-400">Posts</span>
                        </div>
                        <div class="rounded-xl border border-white/5 bg-black/20 p-3 text-center">
                            <strong id="feed-profile-follower-count" class="block text-sm text-white">0</strong>
                            <span class="text-[10px] text-slate-400">Followers</span>
                        </div>
                    </div>
                    <button type="button" data-profile-follow class="mt-3 w-full rounded-xl bg-cyan-500/20 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30">+ Follow</button>
                    <p id="feed-profile-status" class="mt-2 text-center text-[11px] text-slate-400" role="status"></p>
                    <h3 class="mb-2 mt-5 text-[11px] font-bold uppercase tracking-wide text-slate-300">Recent posts</h3>
                    <div id="feed-profile-posts" class="space-y-2"></div>
                    </div>
                </section>`;
            modal.addEventListener('click', event => {
                if (event.target.closest('[data-profile-close]')) closeFeedUserProfile();
                if (event.target.closest('[data-profile-follow]')) {
                    toggleFollowUser(modal.dataset.userId, modal.dataset.userName);
                }
            });
            document.addEventListener('keydown', event => {
                if (event.key === 'Escape' && !modal.classList.contains('hidden')) closeFeedUserProfile();
            });
            document.body.appendChild(modal);
            return modal;
        }

        function closeFeedUserProfile() {
            const modal = document.getElementById('feed-user-profile-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            if (feedProfileReturnFocus instanceof HTMLElement) feedProfileReturnFocus.focus();
        }

        async function openFeedUserProfile(userId, name, photo, level, title) {
            if (!userId) return;
            const modal = getFeedProfileModal();
            if (document.activeElement instanceof HTMLElement) feedProfileReturnFocus = document.activeElement;
            modal.dataset.userId = userId;
            modal.dataset.userName = name || 'Player';
            modal.classList.remove('hidden');
            modal.querySelector('[data-profile-close]')?.focus();
            document.getElementById('feed-user-profile-name').textContent = name || 'Player';
            document.getElementById('feed-user-profile-level').textContent = `LVL ${Number(level) || 1} · ${title || 'Duelist'}`;
            document.getElementById('feed-profile-status').textContent = 'Loading profile…';
            document.getElementById('feed-profile-post-count').textContent = '0';
            document.getElementById('feed-profile-follower-count').textContent = '0';
            document.getElementById('feed-profile-posts').replaceChildren();
            const avatar = modal.querySelector('.feed-profile-avatar-fallback');
            avatar.textContent = (name || 'OZ').slice(0, 2).toUpperCase();
            avatar.style.backgroundImage = '';
            if (photo) {
                try {
                    const url = new URL(photo, window.location.href);
                    if (url.protocol === 'https:' || url.protocol === 'http:') {
                        avatar.style.backgroundImage = `url("${url.href.replace(/"/g, '%22')}")`;
                        avatar.style.backgroundSize = 'cover';
                        avatar.textContent = '';
                    }
                } catch (error) { /* Use initials for invalid avatar URLs. */ }
            }

            if (activeUser.id && !activeUser.isGuest) {
                try {
                    await loadFeedFollowedUsers();
                } catch (error) {
                    console.warn('Could not load followed players:', error);
                }
            }
            const followButton = modal.querySelector('[data-profile-follow]');
            const isSelf = userId === activeUser.id;
            followButton.classList.toggle('hidden', isSelf);
            followButton.textContent = feedFollowedUserIds.has(userId) ? 'Following · Unfollow' : '+ Follow';
            if (!activeUser.id || activeUser.isGuest) {
                document.getElementById('feed-profile-status').textContent = 'Sign in to follow players.';
            }

            const client = getSupabaseAuthClient();
            if (!client) {
                document.getElementById('feed-profile-status').textContent = 'Could not connect to load this profile.';
                return;
            }
            try {
                const [postsResult, followersResult] = await Promise.all([
                    client.from('feed_posts')
                        .select('id, author, author_level, author_title, content, type, created_at', { count: 'exact' })
                        .eq('user_id', userId)
                        .order('created_at', { ascending: false })
                        .limit(20),
                    client.from('user_follows')
                        .select('follower_id', { count: 'exact', head: true })
                        .eq('followed_id', userId)
                ]);
                if (postsResult.error) throw postsResult.error;
                if (followersResult.error) throw followersResult.error;
                const profilePosts = postsResult.data || [];
                document.getElementById('feed-profile-post-count').textContent = String(postsResult.count ?? profilePosts.length);
                document.getElementById('feed-profile-follower-count').textContent = String(followersResult.count || 0);
                const list = document.getElementById('feed-profile-posts');
                list.replaceChildren();
                if (!profilePosts.length) {
                    list.textContent = 'No posts yet.';
                } else {
                    profilePosts.forEach(post => {
                        const item = document.createElement('article');
                        item.className = 'rounded-xl border border-white/5 bg-black/20 p-3';
                        const postText = document.createElement('p');
                        postText.className = 'text-xs leading-5 text-slate-200';
                        postText.textContent = post.content || '';
                        const time = document.createElement('p');
                        time.className = 'mt-1 text-[10px] text-slate-500';
                        time.textContent = post.created_at ? new Date(post.created_at).toLocaleString() : 'Recent';
                        item.append(postText, time);
                        list.appendChild(item);
                    });
                }
                document.getElementById('feed-profile-status').textContent =
                    isSelf ? 'This is your profile.' : activeUser.isGuest ? 'Sign in to follow this player.' : '';
                followButton.textContent = feedFollowedUserIds.has(userId) ? 'Following · Unfollow' : '+ Follow';
            } catch (error) {
                console.error('Could not load player profile:', error);
                document.getElementById('feed-profile-status').textContent =
                    error?.message || 'Could not load this profile. Apply the social follows migration and try again.';
            }
        }

        async function loadFeedFollowedUsers() {
            if (!activeUser.id || activeUser.isGuest || feedFollowedForUserId === activeUser.id) return;
            const client = getSupabaseAuthClient();
            if (!client) return;
            const { data, error } = await client
                .from('user_follows')
                .select('followed_id')
                .eq('follower_id', activeUser.id);
            if (error) {
                console.warn('Could not load followed players:', error);
                return;
            }
            feedFollowedUserIds = new Set((data || []).map(row => row.followed_id));
            feedFollowedForUserId = activeUser.id;
            renderHomeFeed();
        }

        function renderHomeFeed() {
            const container = document.getElementById('home-feed-list');
            if (!container) return;
            const posts = getSocialFeedPosts().filter(post =>
                (post.isPublic !== false || post.userId === activeUser.id)
                && !isRemovedGameDuelPost(post)
            );
            const now = Date.now();

            // FYP Ranking: Recent posts appear at the top, weighted with LVL 1-12 boost and engagemen
            const rankedPosts = [...posts].sort((a, b) => {
                const ageHoursA = Math.max(0, (now - (a.timestamp || now)) / (1000 * 60 * 60));
                const ageHoursB = Math.max(0, (now - (b.timestamp || now)) / (1000 * 60 * 60));
                const recencyScoreA = 1000 / (1 + ageHoursA * 2);
                const recencyScoreB = 1000 / (1 + ageHoursB * 2);
                const fypScoreA = recencyScoreA + ((a.authorLevel || 1) * 15) + ((a.likes || 0) * 5);
                const fypScoreB = recencyScoreB + ((b.authorLevel || 1) * 15) + ((b.likes || 0) * 5);
                return fypScoreB - fypScoreA;
            });

            if (activeUser.id && !activeUser.isGuest && feedFollowedForUserId !== activeUser.id) {
                loadFeedFollowedUsers().catch(error => console.warn('Could not load followed players:', error));
            }

            if (container.dataset.profileActionsBound !== 'true') {
                container.dataset.profileActionsBound = 'true';
                container.addEventListener('click', event => {
                    const profileButton = event.target.closest('[data-profile-user-id]');
                    if (profileButton) {
                        openFeedUserProfile(
                            profileButton.dataset.profileUserId,
                            profileButton.dataset.profileName,
                            profileButton.dataset.profilePhoto,
                            profileButton.dataset.profileLevel,
                            profileButton.dataset.profileTitle
                        );
                        return;
                    }
                    const followButton = event.target.closest('[data-follow-user-id]');
                    if (followButton) {
                        toggleFollowUser(
                            followButton.dataset.followUserId,
                            followButton.dataset.followName
                        );
                    }
                });
            }

            if (!rankedPosts.length) {
                container.innerHTML = '<div class="rounded-2xl border border-white/10 bg-white/5 p-5 text-center"><p class="text-sm font-bold text-white">No community posts yet</p><p class="mt-1 text-xs text-slate-400">Be the first to share something with the arena.</p></div>';
                return;
            }

            container.innerHTML = rankedPosts.map(post => {
                const isMe = post.userId
                    ? post.userId === activeUser.id
                    : (post.author || '').toLowerCase() === (activeUser.name || '').toLowerCase();
                const isFollowing = Boolean(post.userId && feedFollowedUserIds.has(post.userId));
                const authorInitial = (post.author || 'OZ').substring(0, 2).toUpperCase();
                // A post can arrive via realtime at any moment, so the age is
                // recomputed here rather than trusting the label it was stored
                // with — otherwise a 5-minute-old post would read "Just now".
                const timeLabel = feedTimeLabel(post.timestamp, post.timeLabel);

                let attachmentHtml = '';
                if (post.type === 'duel') {
                    const stake = Number(post.stake) || 0;
                    const payload = {
                        id: 'FEED-' + post.id,
                        postId: post.id,
                        challengeId: post.challengeId,
                        hostName: post.author,
                        gameId: post.gameId || 'cave-runner',
                        gameTitle: post.gameTitle || '1v1 Duel',
                        stake,
                        payout: Math.floor(stake * 1.8),
                        isFeedDuel: true
                    };
                    const encodedStr = encodeURIComponent(encodeChallengePayload(payload));
                    if (post.challengeStatus === 'lost_by_forfeit') {
                        attachmentHtml = `
                            <div class="mt-2.5 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-200">
                                <i class="fa-solid fa-circle-xmark mr-1.5"></i>You lost — no score was submitted within 30 minutes. Your score was recorded as 0.
                                <p class="mt-1 text-[10px] font-medium text-rose-200/70">This challenge post is now private and visible only to you.</p>
                            </div>
                        `;
                    } else if (post.challengeStatus === 'won_by_forfeit') {
                        attachmentHtml = `
                            <div class="mt-2.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-200">
                                <i class="fa-solid fa-trophy mr-1.5"></i>You won — your opponent did not submit a score within 30 minutes.
                                <p class="mt-1 text-[10px] font-medium text-emerald-200/70">This completed challenge post is now private.</p>
                            </div>
                        `;
                    } else if (isMe) {
                        // Owner sees Cancel Challenge
                        attachmentHtml = `
                            <div class="mt-2.5 p-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 space-y-2">
                                <div class="flex items-center justify-between text-xs font-extrabold text-amber-300">
                                    <span><i class="fa-solid fa-swords mr-1.5"></i>${post.gameTitle || '1v1 Duel'}</span>
                                    <span class="text-white">Stake: ₦${stake.toLocaleString()}</span>
                                </div>
                                <div class="flex items-center gap-2 text-[10px] text-amber-200/70 py-1">
                                    <i class="fa-solid fa-clock-rotate-left"></i>
                                    <span>Your challenge is live — waiting for an opponent to accept</span>
                                </div>
                                <button type="button" onclick="cancelFeedChallenge('${post.id}')" class="w-full py-2 rounded-xl bg-white/10 hover:bg-rose-500/20 border border-rose-400/30 text-rose-300 font-bold text-xs transition flex items-center justify-center gap-1.5">
                                    <i class="fa-solid fa-xmark"></i>
                                    <span>Cancel Challenge</span>
                                </button>
                            </div>
                        `;
                    } else {
                        // Others see Accept button
                        attachmentHtml = `
                            <div class="mt-2.5 p-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 space-y-2">
                                <div class="flex items-center justify-between text-xs font-extrabold text-amber-300">
                                    <span><i class="fa-solid fa-swords mr-1.5"></i>${post.gameTitle || '1v1 Duel'}</span>
                                    <span class="text-white">Stake: ₦${stake.toLocaleString()}</span>
                                </div>
                                <button type="button" onclick="acceptFeedDuel('${encodedStr}')" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-[#1a0e00] font-black text-xs shadow-md shadow-orange-500/20 hover:brightness-110 transition flex items-center justify-center gap-1.5">
                                    <i class="fa-solid fa-gamepad"></i>
                                    <span>ACCEPT 1v1 DUEL (WIN ₦${Math.floor(stake * 1.8).toLocaleString()})</span>
                                </button>
                            </div>
                        `;
                    }
                } else if (post.type === 'win') {
                    attachmentHtml = `
                        <div class="mt-2.5 p-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 flex items-center justify-between">
                            <div class="flex items-center gap-2 text-emerald-300 text-xs font-extrabold">
                                <i class="fa-solid fa-circle-check text-sm"></i>
                                <span>${Number(post.amount) > 0 ? `₦${Number(post.amount).toLocaleString()} Bank Cashout Verified` : 'Cashout verified'}</span>
                            </div>
                            <span class="text-[9px] font-bold text-emerald-200 bg-emerald-400/20 px-2 py-0.5 rounded-full">INSTANT</span>
                        </div>
                    `;
                }

                return `
                    <div class="app-panel p-4 space-y-3 border border-white/10 hover:border-white/20 transition">
                        <!-- Post Header -->
                        <div class="flex items-center justify-between">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-pink-500 via-brandPurple to-cyan-400 p-0.5 shrink-0 shadow-md">
                                    <div class="w-full h-full rounded-[14px] bg-[#0c0818] flex items-center justify-center font-black text-xs text-white overflow-hidden bg-cover bg-center" style="${post.authorPhoto ? `background-image:url('${post.authorPhoto}')` : ''}">
                                        ${post.authorPhoto ? '' : authorInitial}
                                    </div>
                                </div>
                                <div class="min-w-0">
                                    <div class="flex items-center gap-1.5">
                                        ${post.userId ? `
                                            <button type="button" data-profile-user-id="${post.userId}" data-profile-name="${escapeFeedAttribute(post.author)}" data-profile-photo="${escapeFeedAttribute(post.authorPhoto || '')}" data-profile-level="${Number(post.authorLevel || 1)}" data-profile-title="${escapeFeedAttribute(post.authorTitle || 'Duelist')}" class="font-extrabold text-xs text-white truncate hover:text-cyan-300 transition">${post.author}</button>
                                        ` : `<span class="font-extrabold text-xs text-white truncate">${post.author}</span>`}
                                        <span class="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 text-[#1a0e00] text-[8px] font-black uppercase">LVL ${post.authorLevel || 1}</span>
                                    </div>
                                    <p class="text-[9px] text-slate-400">${post.authorTitle || 'Duelist'} · ${timeLabel}</p>
                                </div>
                            </div>
                            <div class="flex items-center gap-1.5">
                                ${!isMe && post.userId ? `
                                    <button type="button" data-follow-user-id="${post.userId}" data-follow-name="${escapeFeedAttribute(post.author)}" class="px-2.5 py-1 rounded-xl text-[10px] font-bold transition ${isFollowing ? 'bg-white/10 text-slate-300' : 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/30'}">
                                        ${isFollowing ? 'Following' : '+ Follow'}
                                    </button>
                                ` : ''}
                                ${isMe ? `
                                    <button type="button" onclick="deleteFeedPost('${post.id}')" title="Delete post" class="w-7 h-7 flex items-center justify-center rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition text-[11px]">
                                        <i class="fa-solid fa-trash-can"></i>
                                    </button>
                                ` : ''}
                            </div>
                        </div>

                        <!-- Post Body -->
                        <p class="text-xs text-slate-200 leading-5">${post.content}</p>
                        ${attachmentHtml}

                        <!-- Post Actions Footer -->
                        <div class="flex items-center justify-between pt-2 border-t border-white/5 text-[11px] text-slate-400">
                            <button type="button" onclick="likeFeedPost('${post.id}')" class="flex items-center gap-1.5 font-bold transition ${post.likedByMe ? 'text-pink-400' : 'hover:text-white'}">
                                <i class="fa-solid fa-heart ${post.likedByMe ? 'text-pink-500' : ''}"></i>
                                <span>${post.likes || 0}</span>
                            </button>
                            <span class="text-[10px] text-slate-500"><i class="fa-solid fa-chart-line mr-1"></i>FYP Boosted · LVL ${post.authorLevel}</span>
                        </div>
                    </div>
                `;
            }).join('');
        }

        async function cancelFeedChallenge(postId) {
            const post = getSocialFeedPosts().find(item => item.id === postId);
            const confirmation = post?.challengeId
                ? 'Cancel this challenge? The server refunds 80% of the locked stake, and the post will be removed.'
                : 'Remove this older challenge post? It is not connected to a server-locked stake.';
            if (!confirm(confirmation)) return;
            if (post?.challengeId) {
                const client = getSupabaseAuthClient();
                if (!client || !activeUser.id) {
                    alert('Log in and reconnect before cancelling this challenge.');
                    return;
                }
                try {
                    const { error } = await client.rpc('cancel_duel', {
                        p_challenge_id: String(post.challengeId)
                    });
                    if (error) throw error;
                    await refreshWalletFromServer();
                } catch (error) {
                    console.warn('Could not cancel feed challenge:', error);
                    alert(error?.message || 'The challenge could not be cancelled. It may already be paired; your stake has not been changed by this action.');
                    return;
                }
            }
            const posts = getSocialFeedPosts();
            const filtered = posts.filter(p => p.id !== postId);
            saveSocialFeedPosts(filtered);
            if (post?.challengeId) forgetCustomChallenge(String(post.challengeId));
            // Remove it for every other account too, not just this device.
            if (typeof deleteRemoteFeedPost === 'function') deleteRemoteFeedPost(postId);
            addInAppNotification('Challenge Cancelled', 'Your 1v1 challenge post has been removed.', 'info');
            renderHomeFeed();
        }

        function deleteFeedPost(postId) {
            const post = getSocialFeedPosts().find(item => item.id === postId);
            if (post?.type === 'duel') {
                cancelFeedChallenge(postId);
                return;
            }
            if (!confirm('Delete this post?')) return;
            const posts = getSocialFeedPosts();
            const filtered = posts.filter(p => p.id !== postId);
            saveSocialFeedPosts(filtered);
            if (typeof deleteRemoteFeedPost === 'function') deleteRemoteFeedPost(postId);
            renderHomeFeed();
        }



        function setFeedPostStatus(message, isError = false) {
            const status = document.getElementById('feed-post-status');
            if (!status) return;
            status.textContent = message;
            status.classList.toggle('hidden', !message);
            status.classList.toggle('text-rose-300', isError);
            status.classList.toggle('text-emerald-300', Boolean(message) && !isError);
        }

        // Keep the optimistic render responsive, but only keep the post locally
        // when Supabase confirms that it is available to other accounts.
        async function addPostToFeed(newPost) {
            if (typeof broadcastFeedPost !== 'function') {
                throw new Error('The shared feed service is unavailable. Refresh the page and try again.');
            }
            const posts = getSocialFeedPosts();
            posts.unshift(newPost);
            saveSocialFeedPosts(posts);
            renderHomeFeed();
            try {
                await broadcastFeedPost(newPost);
            } catch (error) {
                saveSocialFeedPosts(getSocialFeedPosts().filter(post => post.id !== newPost.id));
                renderHomeFeed();
                throw error;
            }
        }

        async function publishFeedPost() {
            const input = document.getElementById('feed-post-input');
            const text = (input?.value || '').trim();
            if (!text) {
                setFeedPostStatus('Please type something to post.', true);
                return;
            }
            if (feedPublishInProgress) return;
            feedPublishInProgress = true;
            const button = document.querySelector('#feed-post-input')?.closest('.app-panel')?.querySelector('button[onclick="publishFeedPost()"]');
            if (button) button.disabled = true;
            if (input) input.disabled = true;
            setFeedPostStatus('Publishing to the shared feed…');
            try {
                const userLvl = getUserLevelData();
                const photo = getProfilePhoto();
                if (input.dataset.feedDraftText !== text || !input.dataset.feedDraftId) {
                    input.dataset.feedDraftText = text;
                    input.dataset.feedDraftId = 'post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
                }
                const newPost = {
                    id: input.dataset.feedDraftId,
                    userId: activeUser.id || null,
                    author: activeUser.name || 'Player_One',
                    authorLevel: userLvl.level,
                    authorTitle: userLvl.title,
                    authorPhoto: photo,
                    type: 'text',
                    content: text,
                    likes: 0,
                    likedByMe: false,
                    timestamp: Date.now(),
                    timeLabel: 'Just now'
                };
                await addPostToFeed(newPost);
                if (input) input.value = '';
                if (input) {
                    delete input.dataset.feedDraftText;
                    delete input.dataset.feedDraftId;
                }
                setFeedPostStatus('Post shared with other players.');
            } catch (error) {
                setFeedPostStatus(error?.message || 'The post could not be shared. Please try again.', true);
            } finally {
                feedPublishInProgress = false;
                if (button) button.disabled = false;
                if (input) input.disabled = false;
            }
        }

        async function quickShareFeedWin() {
            setFeedPostStatus('Publishing to the shared feed…');
            try {
                const txs = JSON.parse(localStorage.getItem(STORAGE_KEYS.transactions) || '[]');
                const latestWin = txs.find(t => (t.title || '').includes('Win'));
                const amount = Number(latestWin?.amount);
                if (!Number.isFinite(amount) || amount <= 0) {
                    throw new Error('There is no verified win available to share yet.');
                }
                const userLvl = getUserLevelData();
                const photo = getProfilePhoto();
                const newPost = {
                    id: 'post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
                    userId: activeUser.id || null,
                    author: activeUser.name || 'Player_One',
                    authorLevel: userLvl.level,
                    authorTitle: userLvl.title,
                    authorPhoto: photo,
                    type: 'win',
                    amount: amount,
                    content: `🔥 Just racked up a ₦${amount.toLocaleString()} win in the OddZone Arena! Who thinks they can challenge me?`,
                    likes: 0,
                    likedByMe: false,
                    timestamp: Date.now(),
                    timeLabel: 'Just now'
                };
                await addPostToFeed(newPost);
                setFeedPostStatus('Win shared with other players.');
            } catch (error) {
                setFeedPostStatus(error?.message || 'The win could not be shared. Please try again.', true);
            }
        }

        async function postCustomChallengeToFeed() {
            try {
                const challenge = await ensureCustomChallengeOpened();
                if (!challenge) return;
                if (challenge.opponentId) {
                    throw new Error('This challenge has already been accepted and cannot be posted again.');
                }
                const existingPost = getSocialFeedPosts().find(post => post.challengeId === challenge.id);
                if (existingPost) {
                    try {
                        await broadcastFeedPost(existingPost);
                    } catch (error) {
                        closeCreateChallengeModal();
                        switchTab('home');
                        setFeedPostStatus(`Your challenge is still open and its stake remains locked, but its feed post failed: ${error?.message || 'Please try again.'}`, true);
                        return;
                    }
                    closeCreateChallengeModal();
                    switchTab('home');
                    setFeedPostStatus('Challenge shared with other players.');
                    return;
                }
                const game = GAME_CATALOG.find(candidate => candidate.id === challenge.gameId);
                const userLvl = getUserLevelData();
                const photo = getProfilePhoto();
                const newPost = {
                    id: 'duel-' + challenge.id,
                    challengeId: challenge.id,
                    userId: activeUser.id || null,
                    author: activeUser.name || 'Player_One',
                    authorLevel: userLvl.level,
                    authorTitle: userLvl.title,
                    authorPhoto: photo,
                    type: 'duel',
                    gameId: game.id,
                    gameTitle: game.title,
                    stake: challenge.stake,
                    content: `⚔️ Open 1v1 Challenge on ${game.title}! Match my ₦${challenge.stake.toLocaleString()} stake and let's see who gets the highest score in 2 minutes!`,
                    likes: 0,
                    likedByMe: false,
                    timestamp: Date.now(),
                    timeLabel: 'Just now'
                };
                try {
                    await addPostToFeed(newPost);
                } catch (error) {
                    closeCreateChallengeModal();
                    switchTab('home');
                    setFeedPostStatus(`Your challenge is created and its stake is locked, but the feed post failed: ${error?.message || 'Please try again.'}`, true);
                    return;
                }
                setCustomChallengeStatus('Challenge posted. Your stake is locked while it waits for an opponent.', false);
                closeCreateChallengeModal();
                switchTab('home');
                setFeedPostStatus('Challenge shared with other players.');
            } catch (error) {
                setCustomChallengeStatus(error?.message || 'Could not post the challenge.');
                console.warn('Could not post custom challenge:', error);
            }
        }

        async function likeFeedPost(postId) {
            if (!activeUser.id || activeUser.isGuest) {
                setFeedPostStatus('Sign in to like posts.', true);
                return;
            }
            if (feedLikeInProgress.has(postId)) return;
            const posts = getSocialFeedPosts();
            const post = posts.find(p => p.id === postId);
            if (!post) return;
            feedLikeInProgress.add(postId);
            try {
                if (typeof syncFeedLike !== 'function') {
                    throw new Error('The shared like service is unavailable. Refresh the app and try again.');
                }
                const result = await syncFeedLike(postId);
                post.likedByMe = result.liked;
                post.likes = result.likes;
                saveSocialFeedPosts(posts);
                renderHomeFeed();
                setFeedPostStatus('');
            } catch (error) {
                console.error('Could not update feed like:', error);
                setFeedPostStatus(error?.message || 'Could not update the like. Please try again.', true);
            } finally {
                feedLikeInProgress.delete(postId);
            }
        }

        async function toggleFollowUser(userId, userName = 'player') {
            if (!activeUser.id || activeUser.isGuest) {
                const modalStatus = document.getElementById('feed-profile-status');
                if (modalStatus) modalStatus.textContent = 'Sign in to follow players.';
                return;
            }
            if (!userId || userId === activeUser.id) return;
            const client = getSupabaseAuthClient();
            if (!client) {
                const modalStatus = document.getElementById('feed-profile-status');
                if (modalStatus) modalStatus.textContent = 'Follow service is unavailable. Check your connection.';
                return;
            }

            const wasFollowing = feedFollowedUserIds.has(userId);
            const followButton = document.querySelector('#feed-user-profile-modal [data-profile-follow]');
            if (followButton) followButton.disabled = true;
            const status = document.getElementById('feed-profile-status');
            if (status) status.textContent = wasFollowing ? 'Unfollowing…' : 'Following…';
            try {
                const result = wasFollowing
                    ? await client.from('user_follows')
                        .delete()
                        .eq('follower_id', activeUser.id)
                        .eq('followed_id', userId)
                    : await client.from('user_follows')
                        .insert({ follower_id: activeUser.id, followed_id: userId });
                if (result.error) throw result.error;
                if (wasFollowing) feedFollowedUserIds.delete(userId);
                else feedFollowedUserIds.add(userId);
                await loadProfileFollowCounts();
                if (status) status.textContent = wasFollowing ? `You unfollowed ${userName}.` : `You are following ${userName}.`;
                if (followButton) followButton.textContent = wasFollowing ? '+ Follow' : 'Following · Unfollow';
                renderHomeFeed();
                if (document.getElementById('feed-user-profile-modal')?.dataset.userId === userId) {
                    openFeedUserProfile(userId, userName,
                        document.querySelector(`[data-profile-user-id="${userId}"]`)?.dataset.profilePhoto || '',
                        document.querySelector(`[data-profile-user-id="${userId}"]`)?.dataset.profileLevel || '1',
                        document.querySelector(`[data-profile-user-id="${userId}"]`)?.dataset.profileTitle || 'Duelist');
                }
            } catch (error) {
                console.error('Could not update follow relationship:', error);
                if (status) status.textContent = error?.message || 'Could not update follow. Apply the social follows migration and try again.';
            } finally {
                if (followButton) followButton.disabled = false;
            }
        }

        async function acceptFeedDuel(encodedChallenge) {
            try {
                const payload = decodeChallengePayload(encodedChallenge);
                await showChallengeAcceptance(payload?.challengeId);
            } catch(e) {
                console.warn('Feed duel accept error:', e);
                const errEl = document.getElementById('accept-challenge-err');
                const modal = document.getElementById('custom-challenge-accept-modal');
                const unavailable = isChallengeUnavailableError(e);
                if (errEl) errEl.textContent = unavailable
                    ? 'That challenge was already accepted or closed. Check Open 1v1 Challenges for current matches.'
                    : e?.message || 'Could not verify this challenge.';
                if (modal) modal.classList.remove('hidden');
                if (unavailable && typeof window.loadPendingBets === 'function') window.loadPendingBets();
            }
        }

        // ── TOP 20 ARENA LEADERBOARD (SPECIFIC GAME) ─────────────────────────
        function renderGameLeaderboard(gameId) {
            const list = document.getElementById('game-leaderboard-list');
            if (!list) return;
            const render = entries => {
                if (!entries.length) {
                    list.innerHTML = '<p class="text-[10px] text-slate-500">No practice scores for this game yet.</p>';
                    return;
                }
                list.innerHTML = entries.map((entry, index) => {
                    const rank = index + 1;
                    const score = Number(entry.score) || 0;
                    const name = entry.player_name || entry.playerName || 'Player';
                    const safeName = String(name).replace(/[&<>"']/g, character => ({
                        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
                    })[character]);
                    const badgeColor = rank === 1
                    ? 'bg-amber-400 text-[#1a0e00] font-black'
                    : rank === 2
                    ? 'bg-slate-300 text-[#0f172a] font-black'
                    : rank === 3
                    ? 'bg-amber-600 text-white font-black'
                    : 'bg-white/5 text-slate-400 font-bold';
                    return `
                        <div class="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/5 hover:border-cyan-400/30 transition text-xs">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <span class="w-5 h-5 rounded-full ${badgeColor} flex items-center justify-center text-[10px] shrink-0">${rank}</span>
                                <span class="font-bold text-white truncate block text-[11px]">${safeName}</span>
                            </div>
                            <div class="text-right">
                                <span class="font-mono font-extrabold text-cyan-300 text-xs">${score.toLocaleString()}</span>
                                <span class="text-[9px] text-slate-500 block">pts</span>
                            </div>
                        </div>
                    `;
                }).join('');
            };

            const client = getSupabaseAuthClient();
            const cacheKey = `game:${gameId}`;
            if (client) {
                if (practiceLeaderboardCache.has(cacheKey)) {
                    render(practiceLeaderboardCache.get(cacheKey));
                    return;
                }
                if (practiceLeaderboardRequests.has(cacheKey)) return;
                list.innerHTML = '<p class="text-[10px] text-slate-500">Loading practice scores…</p>';
                practiceLeaderboardRequests.add(cacheKey);
                client.rpc('get_practice_leaderboard', { p_game_id: gameId })
                    .then(({ data, error }) => {
                        if (error) throw error;
                        const entries = Array.isArray(data) ? data : [];
                        practiceLeaderboardCache.set(cacheKey, entries);
                        render(entries);
                    })
                    .catch(error => {
                        console.warn('Could not load game practice leaderboard:', error);
                        list.innerHTML = '<p class="text-[10px] text-rose-300">Practice scores could not be loaded.</p>';
                    })
                    .finally(() => practiceLeaderboardRequests.delete(cacheKey));
                return;
            }

            const localScores = readPracticeScores()
                .filter(result => result.gameId === gameId)
                .sort((first, second) => second.score - first.score)
                .slice(0, 20);
            render(localScores);
        }

        // Auto-apply saved theme and preferences on load
        //
        // Deferred until DOMContentLoaded on purpose. renderHomeFeed() calls
        // feedTimeLabel(), which is defined in liveActivity.js -- a classic
        // script loaded with `defer`. Deferred scripts always run AFTER the
        // document has finished parsing, but this inline script executes during
        // parsing, so calling this straight away threw
        // "ReferenceError: feedTimeLabel is not defined". Because that throw
        // happened at the very end of this script, every function declaration
        // and binding above it still initialised, but every statement AFTER the
        // throw was skipped -- and more importantly the error escaped as an
        // uncaught exception that aborted the rest of the block, leaving the
        // home feed permanently blank and, on some paths, later top-level code
        // unrun. Deferred scripts are guaranteed by the spec to have executed
        // before DOMContentLoaded fires, so this is the earliest safe moment.
        document.addEventListener('DOMContentLoaded', function () {
            const savedTheme = localStorage.getItem('oddzone-theme') === 'light' ? 'light' : 'dark';
            applyTheme(savedTheme);
            updateThemeButtons(savedTheme);
            updateSoundUI();
            updateNotificationUI();
            checkUrlForCustomChallenge();
            renderProfileRecentActivity();
            updateUserAvatarsUI();
            updateProfileLevelUI();
            renderWithdrawalTicker();
            renderHomeFeed();
        });

        // ── launch-path handles for automated checks ─────────────────────────
        // These are plain function declarations, so inside this script the names
        // already resolve on the global scope; assigning them onto window is
        // only so an external harness (or the browser console) can reach them.
        window.verifyGameFileThenLaunch = verifyGameFileThenLaunch;
        window.checkGameFileAvailable = checkGameFileAvailable;
        window.showGameLoadError = showGameLoadError;
        window.launchGameModule = launchGameModule;

        window.openWithdrawModal = openWithdrawModal;

        // matchmaking.js (an ES module) reads these off window: they are
        // script-scoped here, so without the handles the duel screens lose the
        // game titles and the "top up wallet" shortcut. The routing helpers are
        // exposed as well so the catalog paths can be checked from the console.
        window.GAME_CATALOG = GAME_CATALOG;
        window.switchTab = switchTab;
        window.openGameOptions = openGameOptions;
        window.renderGameCards = renderGameCards;
        window.buildGameUrl = buildGameUrl;
        window.resolveGameUrl = resolveGameUrl;
        // assetUrl is declared at the top of this block now (see the note
        // there), so this handle is always resolvable.
        window.assetUrl = assetUrl;

        // Welcome-screen entry points. The "START PLAYING" / "Log in" buttons
        // use inline onclick handlers, and an inline handler resolves its names
        // on the GLOBAL object. These functions are declared in this script's
        // scope, so without these handles every tap threw
        //   ReferenceError: openWelcomeAuth is not defined
        // and the sign-up / log-in screen could not be opened at all.
        window.openWelcomeAuth = openWelcomeAuth;
        window.switchAuthTab = switchAuthTab;

        window.toggleSettingsNotifications = toggleSettingsNotifications;
        window.openDuelFromNotification = openDuelFromNotification;

        // Re-wire the welcome buttons after this file finishes, so a late re-render
        // of the welcome view can never leave them without a listener.
        window.__wireWelcomeAuthButtons = wireWelcomeAuthButtons;
        wireWelcomeAuthButtons();
        document.addEventListener('DOMContentLoaded', wireWelcomeAuthButtons);