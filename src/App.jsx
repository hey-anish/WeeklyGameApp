import { useEffect, useState } from 'react';
import { db, auth } from './firebase';

import {
  doc,
  onSnapshot,
  setDoc,
  collection,
  addDoc,
  serverTimestamp,
  getDocs,
  query,
  where,
  updateDoc,
  orderBy,
} from 'firebase/firestore';

import {
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
} from 'firebase/auth';

const defaultPlayers = [
  'SBB',
  'Jay',
  'Naveen',
  'Kiran',
  'Anish',
  'Ranjan',
  'Bhanu',
  'Raj',
  'Krishna',
  'Mandy',
  'Gopi',
];

function createNewGame() {
  return {
    gameDate: new Date().toISOString().slice(0, 10),
    buyinAmount: 50,
    chipsPerDollar: 4,
    totalAdditionalBuyinsSet: 30,
    status: 'ACTIVE',
    players: defaultPlayers.map((name) => ({
      name,
      additionalBuyins: 0,
      chipsReturned: 0,
    })),
    auditLog: [],
  };
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function money(n) {
  const value = Number(n || 0);
  return `${value >= 0 ? '+' : ''}$${value.toFixed(2)}`;
}

function plainMoney(n) {
  return `$${Number(n || 0).toFixed(2)}`;
}

export default function App() {
  const [game, setGame] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [settlements, setSettlements] = useState([]);
  const [unsettledGames, setUnsettledGames] = useState([]);
  const [showSettlements, setShowSettlements] = useState(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setIsAdmin(!!user);
    });

    const activeGameRef = doc(db, 'games', 'activeGame');

    const unsubGame = onSnapshot(activeGameRef, async (snap) => {
      if (snap.exists()) {
        setGame(snap.data());
      } else {
        const starter = createNewGame();
        await setDoc(activeGameRef, starter);
      }
    });

    const settleQuery = query(
      collection(db, 'settlements'),
      orderBy('settledAt', 'desc')
    );

    const unsubSettlements = onSnapshot(settleQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      setSettlements(list);
    });

    const unsettledQuery = query(
      collection(db, 'completedGames'),
      where('status', '==', 'UNSETTLED')
    );

    const unsubUnsettled = onSnapshot(unsettledQuery, (snap) => {
      const list = snap.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));

      list.sort((a, b) => {
        const da = a.gameDate || '';
        const db = b.gameDate || '';
        return da.localeCompare(db);
      });

      setUnsettledGames(list);
    });

    return () => {
      unsubAuth();
      unsubGame();
      unsubSettlements();
      unsubUnsettled();
    };
  }, []);

  async function login() {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      alert(err.message);
    }
  }

  async function logout() {
    await signOut(auth);
  }

  async function saveGame(newGame) {
    setGame(newGame);
    await setDoc(doc(db, 'games', 'activeGame'), newGame);
  }

  function updateSetting(field, value) {
    if (!isAdmin) return;

    const g = structuredClone(game);

    if (field === 'gameDate') {
      g[field] = value;
    } else {
      g[field] = Number(value || 0);
    }

    saveGame(g);
  }

  function addBuyin(index) {
    if (!isAdmin) return;

    const g = structuredClone(game);
    g.players[index].additionalBuyins += 1;

    const runningTotal = g.players.reduce(
      (sum, p) => sum + Number(p.additionalBuyins || 0),
      0
    );

    g.auditLog.push({
      time: new Date().toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      }),
      player: g.players[index].name,
      total: runningTotal,
    });

    saveGame(g);
  }

  function updateChips(index, value) {
    if (!isAdmin) return;

    const g = structuredClone(game);
    g.players[index].chipsReturned = Number(value || 0);

    saveGame(g);
  }

  function updatePlayerName(index, value) {
    if (!isAdmin) return;

    const g = structuredClone(game);
    g.players[index].name = value;

    saveGame(g);
  }

  function addPlayer() {
    if (!isAdmin) return;

    const g = structuredClone(game);
    g.players.push({
      name: 'New Player',
      additionalBuyins: 0,
      chipsReturned: 0,
    });

    saveGame(g);
  }

  function deletePlayer(index) {
    if (!isAdmin) return;

    if (!confirm('Delete this player?')) return;

    const g = structuredClone(game);
    g.players.splice(index, 1);

    saveGame(g);
  }

  function calculatePlayerResults(sourceGame = game) {
    return sourceGame.players.map((p) => {
      const initialBuyins = 1;
      const additionalBuyins = Number(p.additionalBuyins || 0);
      const totalBuyins = initialBuyins + additionalBuyins;
      const buyinAmount = Number(sourceGame.buyinAmount || 0);
      const chipsPerDollar = Number(sourceGame.chipsPerDollar || 1);
      const chipsReturned = Number(p.chipsReturned || 0);

      const moneyIn = totalBuyins * buyinAmount;
      const chipValueReturned = chipsReturned / chipsPerDollar;
      const net = chipValueReturned - moneyIn;

      return {
        name: p.name,
        initialBuyins,
        additionalBuyins,
        totalBuyins,
        chipsReturned,
        moneyIn: round2(moneyIn),
        chipValueReturned: round2(chipValueReturned),
        net: round2(net),
      };
    });
  }

  function calculateTotals(sourceGame = game) {
    const playerResults = calculatePlayerResults(sourceGame);

    const totalMoneyIn = playerResults.reduce((s, p) => s + p.moneyIn, 0);
    const totalChipValueReturned = playerResults.reduce(
      (s, p) => s + p.chipValueReturned,
      0
    );

    return {
      totalMoneyIn: round2(totalMoneyIn),
      totalChipValueReturned: round2(totalChipValueReturned),
      difference: round2(totalChipValueReturned - totalMoneyIn),
    };
  }

  async function saveGameAtEnd() {
    if (!isAdmin) return;

    if (!confirm('Save this completed game and keep it in history?')) return;

    const playerResults = calculatePlayerResults(game);
    const totals = calculateTotals(game);

    const completedGame = {
      ...game,
      status: 'UNSETTLED',
      closedAt: new Date().toISOString(),
      monthKey: new Date(game.gameDate || new Date()).toISOString().slice(0, 7),
      playerResults,
      totals,
    };

    await addDoc(collection(db, 'completedGames'), {
      ...completedGame,
      createdAt: serverTimestamp(),
    });

    alert('Game saved to history with player net results.');
  }

  async function startNewGame() {
    if (!isAdmin) return;

    if (
      !confirm(
        'Start a new active game? This will clear current players, chips, and audit log.'
      )
    ) {
      return;
    }

    await saveGame(createNewGame());
  }

  function calculateOptimizedPayments(netMap) {
    const winners = Object.entries(netMap)
      .filter(([, net]) => net > 0.009)
      .map(([name, net]) => ({ name, amount: net }))
      .sort((a, b) => b.amount - a.amount);

    const losers = Object.entries(netMap)
      .filter(([, net]) => net < -0.009)
      .map(([name, net]) => ({ name, amount: Math.abs(net) }))
      .sort((a, b) => b.amount - a.amount);

    const payments = [];
    let i = 0;
    let j = 0;

    while (i < losers.length && j < winners.length) {
      const amount = Math.min(losers[i].amount, winners[j].amount);

      if (amount > 0.009) {
        payments.push({
          from: losers[i].name,
          to: winners[j].name,
          amount: round2(amount),
        });
      }

      losers[i].amount -= amount;
      winners[j].amount -= amount;

      if (losers[i].amount < 0.01) i++;
      if (winners[j].amount < 0.01) j++;
    }

    return payments;
  }

  async function runSettleUp() {
    if (!isAdmin) return;

    if (!confirm('Run settle up for all UNSETTLED completed games?')) return;

    const q = query(
      collection(db, 'completedGames'),
      where('status', '==', 'UNSETTLED')
    );

    const snap = await getDocs(q);

    if (snap.empty) {
      alert('No unsettled games found.');
      return;
    }

    const netMap = {};
    const gameBreakdown = [];

    snap.docs.forEach((gameDoc) => {
      const data = gameDoc.data();
      const results = data.playerResults || [];

      gameBreakdown.push({
        id: gameDoc.id,
        gameDate: data.gameDate || '',
        closedAt: data.closedAt || '',
        playerResults: results,
      });

      results.forEach((p) => {
        const name = p.name;
        const net = Number(p.net || 0);

        if (!name) return;

        if (!netMap[name]) netMap[name] = 0;
        netMap[name] += net;
      });
    });

    gameBreakdown.sort((a, b) => {
      const da = a.gameDate || '';
      const db = b.gameDate || '';
      return da.localeCompare(db);
    });

    const playerTotals = Object.keys(netMap)
      .map((name) => ({
        name,
        net: round2(netMap[name]),
      }))
      .sort((a, b) => b.net - a.net);

    const payments = calculateOptimizedPayments(netMap);

    await addDoc(collection(db, 'settlements'), {
      settledAt: serverTimestamp(),
      settledAtText: new Date().toLocaleString(),
      status: 'COMPLETED',
      playerTotals,
      payments,
      gameBreakdown,
    });

    for (const gameDoc of snap.docs) {
      await updateDoc(doc(db, 'completedGames', gameDoc.id), {
        status: 'SETTLED',
        settledAt: serverTimestamp(),
        settledAtText: new Date().toLocaleString(),
      });
    }

    alert('Settlement completed and saved. Use View Settlement History to see it.');
  }

  function buildMatrixFromGames(games, playerTotals = []) {
    const playerNames = new Set();

    games.forEach((g) => {
      (g.playerResults || []).forEach((p) => {
        if (p.name) playerNames.add(p.name);
      });
    });

    playerTotals.forEach((p) => {
      if (p.name) playerNames.add(p.name);
    });

    const sortedPlayers = Array.from(playerNames).sort();

    const calculatedTotals = {};

    sortedPlayers.forEach((player) => {
      calculatedTotals[player] = 0;

      games.forEach((g) => {
        const result = (g.playerResults || []).find((p) => p.name === player);
        if (result) calculatedTotals[player] += Number(result.net || 0);
      });

      calculatedTotals[player] = round2(calculatedTotals[player]);
    });

    return (
      <div className="matrixWrap">
        <table className="settlementMatrix">
          <thead>
            <tr>
              <th>Player</th>

              {games.map((g, index) => (
                <th key={g.id || index}>
                  Game {index + 1}
                  <br />
                  <small>{g.gameDate || ''}</small>
                </th>
              ))}

              <th>Current / Final Net</th>
            </tr>
          </thead>

          <tbody>
            {sortedPlayers.map((player) => {
              const totalObj = playerTotals.find((p) => p.name === player);
              const finalNet =
                totalObj && totalObj.net !== undefined
                  ? Number(totalObj.net || 0)
                  : calculatedTotals[player];

              return (
                <tr key={player}>
                  <td>{player}</td>

                  {games.map((g, index) => {
                    const result = (g.playerResults || []).find(
                      (p) => p.name === player
                    );

                    if (!result) {
                      return (
                        <td key={g.id || index} className="mutedCell">
                          -
                        </td>
                      );
                    }

                    return (
                      <td
                        key={g.id || index}
                        className={result.net >= 0 ? 'positive' : 'negative'}
                      >
                        {money(result.net)}
                      </td>
                    );
                  })}

                  <td className={finalNet >= 0 ? 'positive' : 'negative'}>
                    {money(finalNet)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (!game) {
    return <div className="loading">Loading game...</div>;
  }

  const runningTotal = game.players.reduce(
    (sum, p) => sum + Number(p.additionalBuyins || 0),
    0
  );

  const remaining = Number(game.totalAdditionalBuyinsSet || 0) - runningTotal;

  const totals = calculateTotals(game);

  return (
    <div className="app">
      <h1>♠ Poker Weekly Tracker</h1>

      <div className="topbar">
        {!isAdmin ? (
          <>
            <input
              placeholder="admin email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <input
              type="password"
              placeholder="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <button onClick={login}>Admin Login</button>
            <span className="readonly">Read-only view</span>
          </>
        ) : (
          <>
            <button onClick={logout}>Logout Admin</button>
            <span className="admin">Admin edit mode</span>
          </>
        )}
      </div>

      <div className="settings">
        <label>
          Game Date
          <input
            type="date"
            value={game.gameDate || ''}
            disabled={!isAdmin}
            onChange={(e) => updateSetting('gameDate', e.target.value)}
          />
        </label>

        <label>
          Buy-in $
          <input
            type="number"
            value={game.buyinAmount}
            disabled={!isAdmin}
            onChange={(e) => updateSetting('buyinAmount', e.target.value)}
          />
        </label>

        <label>
          Chips per $
          <input
            type="number"
            value={game.chipsPerDollar}
            disabled={!isAdmin}
            onChange={(e) => updateSetting('chipsPerDollar', e.target.value)}
          />
        </label>

        <label>
          Total Additional Buyins Set
          <input
            type="number"
            value={game.totalAdditionalBuyinsSet}
            disabled={!isAdmin}
            onChange={(e) =>
              updateSetting('totalAdditionalBuyinsSet', e.target.value)
            }
          />
        </label>
      </div>

      <div className="stats">
        <div className="card">
          <div>Total Additional Buyins Set</div>
          <h2>{game.totalAdditionalBuyinsSet}</h2>
        </div>

        <div className="card">
          <div>Running Additional Buyins</div>
          <h2>{runningTotal}</h2>
        </div>

        <div className="card">
          <div>Remaining Additional Buyins</div>
          <h2>{remaining}</h2>
        </div>
      </div>

      <div className="balanceBox">
        <h2>Balance Check</h2>

        <div className="balanceGrid">
          <div>
            <span>Total Money In</span>
            <b>{plainMoney(totals.totalMoneyIn)}</b>
          </div>

          <div>
            <span>Total Chip Value Returned</span>
            <b>{plainMoney(totals.totalChipValueReturned)}</b>
          </div>

          <div>
            <span>Difference</span>
            <b className={totals.difference === 0 ? 'positive' : 'negative'}>
              {money(totals.difference)}
            </b>
          </div>

          <div>
            <span>Status</span>
            <b
              className={
                Math.abs(totals.difference) < 0.01 ? 'positive' : 'negative'
              }
            >
              {Math.abs(totals.difference) < 0.01
                ? '✅ Balanced'
                : totals.difference > 0
                ? '⚠ Plus'
                : '⚠ Minus'}
            </b>
          </div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Player</th>
            <th>Additional Buyins</th>
            <th>Chips Returned</th>
            <th>Money In</th>
            <th>Chip Value Returned</th>
            <th>Net</th>
            <th></th>
          </tr>
        </thead>

        <tbody>
          {game.players.map((p, index) => {
            const totalBuyins = 1 + Number(p.additionalBuyins || 0);
            const moneyIn = totalBuyins * Number(game.buyinAmount || 0);
            const chipValueReturned =
              Number(p.chipsReturned || 0) / Number(game.chipsPerDollar || 1);
            const net = chipValueReturned - moneyIn;

            return (
              <tr key={index}>
                <td>
                  {isAdmin ? (
                    <input
                      value={p.name}
                      onChange={(e) => updatePlayerName(index, e.target.value)}
                    />
                  ) : (
                    <span>{p.name}</span>
                  )}
                </td>

                <td>{p.additionalBuyins}</td>

                <td>
                  {isAdmin ? (
                    <input
                      type="number"
                      value={p.chipsReturned}
                      onChange={(e) => updateChips(index, e.target.value)}
                    />
                  ) : (
                    <span>{p.chipsReturned}</span>
                  )}
                </td>

                <td>{plainMoney(moneyIn)}</td>

                <td>{plainMoney(chipValueReturned)}</td>

                <td className={net >= 0 ? 'positive' : 'negative'}>
                  {money(net)}
                </td>

                <td>
                  {isAdmin && (
                    <div className="rowButtons">
                      <button onClick={() => addBuyin(index)}>+ Buyin</button>
                      <button
                        className="delete"
                        onClick={() => deletePlayer(index)}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {isAdmin && (
        <div className="actions">
          <button onClick={addPlayer}>+ Add Player</button>
          <button onClick={saveGameAtEnd}>Save Game at End</button>
          <button onClick={startNewGame}>Start New Game</button>
          <button onClick={runSettleUp}>Run Settle Up</button>
        </div>
      )}

      <div className="actions">
        <button onClick={() => setShowSettlements(!showSettlements)}>
          {showSettlements ? 'Hide Settlement History' : 'View Settlement History'}
        </button>
      </div>

      {showSettlements && (
        <div className="settlements">
          <h2>Current Unsettled Games</h2>

          {unsettledGames.length === 0 ? (
            <p>No unsettled games right now.</p>
          ) : (
            <>
              <p className="hintText">
                These are saved games not settled yet. This is the current
                mid-month running total.
              </p>
              {buildMatrixFromGames(unsettledGames)}
            </>
          )}

          <h2>Previous Settlement History</h2>

          {settlements.length === 0 && <p>No settlements yet.</p>}

          {settlements.map((s) => (
            <div key={s.id} className="settlementCard">
              <h3>Settled: {s.settledAtText || 'Saved settlement'}</h3>

              <h4>Who Pays Whom</h4>

              {!s.payments || s.payments.length === 0 ? (
                <p>Everyone is even.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Who Pays</th>
                      <th>Who Receives</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.payments.map((p, i) => (
                      <tr key={i}>
                        <td>{p.from}</td>
                        <td>{p.to}</td>
                        <td>{plainMoney(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <h4>Player Net by Game</h4>
              {buildMatrixFromGames(s.gameBreakdown || [], s.playerTotals || [])}
            </div>
          ))}
        </div>
      )}

      <div className="audit">
        <h2>Audit Log</h2>

        {game.auditLog.length === 0 && <p>No additional buyins yet.</p>}

        {game.auditLog.map((a, i) => (
          <div key={i} className="auditRow">
            <span>{a.time}</span>
            <span>{a.player}</span>
            <span>Running Total: {a.total}</span>
          </div>
        ))}
      </div>
    </div>
  );
}