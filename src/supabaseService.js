import { supabase } from './supabaseClient';

/**
 * Supabase Service Database Helpers
 * Integrates the React state models with Supabase Tables.
 * Includes automatic fallback/logging if tables do not exist yet.
 */

// ── Auth Helpers ──────────────────────────────────────────────────────────

export async function signUpUser(email, password, name) {
  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { name: name.trim() }
    }
  });

  if (error) throw error;

  const user = data.user;
  if (user) {
    // Insert profile into public.users table
    const avatar = name.trim().slice(0, 2).toUpperCase();
    const { error: profileError } = await supabase
      .from('users')
      .insert([{
        id: user.id,
        name: name.trim(),
        email: cleanEmail,
        avatar_text: avatar
      }]);
    
    // Ignore profile table error if it's already there or schema isn't fully migrated
    if (profileError) {
      console.warn("Could not insert user profile row, but auth succeeded:", profileError);
    }

    return {
      id: user.id,
      name: name.trim(),
      email: cleanEmail,
      avatar
    };
  }
  return null;
}

export async function signInUser(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });

  if (error) throw error;

  const user = data.user;
  if (user) {
    // Fetch profile details
    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', user.id)
      .single();

    const name = profile?.name || user.user_metadata?.name || 'Trader';
    const avatar = profile?.avatar_text || name.slice(0, 2).toUpperCase();

    return {
      id: user.id,
      name,
      email: user.email,
      avatar
    };
  }
  return null;
}

export async function signOutUser() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// ── Account Settings Helpers ──────────────────────────────────────────────

export async function fetchUserAccounts(userId) {
  const { data, error } = await supabase
    .from('accounts')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true);

  if (error) {
    console.error("Error fetching accounts from Supabase:", error);
    return null;
  }
  return data;
}

export async function createOrUpdateAccount(userId, accountId, mode, settings, strategy = 'controlled', activePhase = 1) {
  const payload = {
    user_id: userId,
    mode,
    name: mode === 'propfirm' ? (settings.firmName || 'Prop Firm Challenge') : (settings.accountName || 'Live Account'),
    account_size: settings.accountSize || 10000,
    commission_per_lot: settings.commissionPerLot || 7.00,
    strategy,
    active_phase: activePhase,
    is_active: true,
  };

  if (mode === 'propfirm') {
    payload.firm_name = settings.firmName || 'Prop Firm';
    payload.num_phases = settings.numPhases || 2;
    payload.p1_target_percent = settings.p1TargetPercent || 8;
    payload.p2_target_percent = settings.p2TargetPercent || 6;
    payload.daily_drawdown_percent = settings.dailyDrawdownPercent || 4;
    payload.max_drawdown_percent = settings.maxDrawdownPercent || 10;
    payload.max_trades_per_day = settings.maxTradesPerDay || 3;
    payload.max_losses_per_day = settings.maxLossesPerDay || 2;
    payload.daily_target_profit_pct = settings.dailyTargetProfitPercent || 1;
  }

  if (accountId) {
    // Update
    const { data, error } = await supabase
      .from('accounts')
      .update(payload)
      .eq('id', accountId)
      .select()
      .single();
    if (error) throw error;
    return data;
  } else {
    // Insert
    const { data, error } = await supabase
      .from('accounts')
      .insert([payload])
      .select()
      .single();
    if (error) throw error;
    return data;
  }
}

// ── Trade Journal Helpers ──────────────────────────────────────────────────

export async function fetchTrades(accountId) {
  const { data: tradesData, error: tradesError } = await supabase
    .from('trades')
    .select('*')
    .eq('account_id', accountId)
    .order('trade_date', { ascending: true });

  if (tradesError) {
    console.error("Error fetching trades:", tradesError);
    return null;
  }

  // Fetch executions for all trades of this account
  const tradeIds = tradesData.map(t => t.id);
  let executionsMap = {};
  
  if (tradeIds.length > 0) {
    const { data: execData, error: execError } = await supabase
      .from('trade_executions')
      .select('*')
      .in('trade_id', tradeIds)
      .order('sequence_no', { ascending: true });

    if (!execError && execData) {
      execData.forEach(ex => {
        if (!executionsMap[ex.trade_id]) {
          executionsMap[ex.trade_id] = [];
        }
        executionsMap[ex.trade_id].push({
          type: ex.execution_type,
          side: ex.side,
          lots: parseFloat(ex.lots),
          price: parseFloat(ex.price),
          time: ex.executed_at || ''
        });
      });
    }
  }

  // Map to frontend Trade object format
  return tradesData.map(t => ({
    id: t.id,
    pair: t.pair,
    session: t.session,
    direction: t.direction,
    lots: parseFloat(t.lots),
    risk: parseFloat(t.risk_amount || 0),
    slPips: parseFloat(t.sl_pips || 0),
    result: t.result,
    pl: parseFloat(t.gross_pl),
    setup: t.setup || '',
    tags: t.tags ? t.tags.join(', ') : '',
    grade: t.grade,
    emotionBefore: t.emotion_before || 'Calm',
    entryHour: t.entry_hour !== null ? t.entry_hour : new Date().getHours(),
    date: t.trade_date,
    executions: executionsMap[t.id] || []
  }));
}

export async function saveTradeToSupabase(userId, accountId, trade) {
  // If trade has tags, parse them into array
  const parsedTags = trade.tags
    ? trade.tags.split(',').map(tag => tag.trim().replace(/^#/, '')).filter(Boolean)
    : [];

  const tradePayload = {
    account_id: accountId,
    user_id: userId,
    pair: trade.pair,
    direction: trade.direction,
    session: trade.session,
    entry_hour: parseInt(trade.entryHour) || 0,
    trade_date: trade.date || new Date().toISOString().split('T')[0],
    lots: parseFloat(trade.lots) || 0.1,
    risk_amount: parseFloat(trade.risk) || 0,
    sl_pips: parseFloat(trade.slPips) || 0,
    setup: trade.setup || '',
    tags: parsedTags,
    result: trade.result,
    gross_pl: parseFloat(trade.pl) || 0,
    commission: parseFloat(trade.commission) || 0,
    grade: trade.grade || 'B',
    emotion_before: trade.emotionBefore || 'Calm',
    checklist_score: trade.checklistScore || 0
  };

  let savedTradeId = trade.id;

  if (trade.id && typeof trade.id === 'string' && trade.id.length > 10 && !trade.id.startsWith('demo-')) {
    // Update trade
    const { error } = await supabase
      .from('trades')
      .update(tradePayload)
      .eq('id', trade.id);
    if (error) throw error;
  } else {
    // Insert new trade
    const { data, error } = await supabase
      .from('trades')
      .insert([tradePayload])
      .select()
      .single();
    if (error) throw error;
    savedTradeId = data.id;
  }

  // Clear existing executions for this trade and insert updated ones
  if (savedTradeId) {
    await supabase.from('trade_executions').delete().eq('trade_id', savedTradeId);

    if (trade.executions && trade.executions.length > 0) {
      const execPayloads = trade.executions.map((ex, index) => ({
        trade_id: savedTradeId,
        execution_type: ex.type,
        side: ex.side,
        lots: parseFloat(ex.lots) || 0.1,
        price: parseFloat(ex.price) || 0,
        executed_at: ex.time || null,
        sequence_no: index + 1
      }));
      const { error: execError } = await supabase.from('trade_executions').insert(execPayloads);
      if (execError) console.error("Error saving executions to Supabase:", execError);
    }
  }

  return savedTradeId;
}

export async function deleteTradeFromSupabase(tradeId) {
  if (!tradeId || typeof tradeId !== 'string' || tradeId.startsWith('demo-')) return;
  const { error } = await supabase
    .from('trades')
    .delete()
    .eq('id', tradeId);
  if (error) throw error;
}

// ── Daily Rules Helpers ───────────────────────────────────────────────────

export async function fetchDailyRules(userId) {
  const { data, error } = await supabase
    .from('daily_rules')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (error) {
    console.error("Error fetching rules:", error);
    return null;
  }

  if (data.length === 0) return null;

  // Fetch checked state for today
  const todayStr = new Date().toISOString().split('T')[0];
  const ruleIds = data.map(r => r.id);
  const { data: checksData } = await supabase
    .from('daily_rule_checks')
    .select('*')
    .in('rule_id', ruleIds)
    .eq('checked_on', todayStr);

  const checkedMap = {};
  if (checksData) {
    checksData.forEach(c => {
      checkedMap[c.rule_id] = c.checked;
    });
  }

  return data.map(r => ({
    id: r.id,
    text: r.rule_text,
    checked: !!checkedMap[r.id]
  }));
}

export async function saveDailyRuleCheck(ruleId, checked) {
  const todayStr = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase
    .from('daily_rule_checks')
    .upsert([{
      rule_id: ruleId,
      checked_on: todayStr,
      checked: checked
    }], { onConflict: 'rule_id,checked_on' });

  if (error) {
    console.error("Error updating rule check on Supabase:", error);
  }
}

export async function saveDailyRulesList(userId, accountId, rules) {
  // Save new rules list to database
  // Deactivate old rules
  await supabase
    .from('daily_rules')
    .update({ is_active: false })
    .eq('user_id', userId);

  const payloads = rules.map((r, i) => ({
    user_id: userId,
    account_id: accountId || null,
    rule_text: r.text,
    sort_order: i + 1,
    is_active: true
  }));

  const { data, error } = await supabase
    .from('daily_rules')
    .insert(payloads)
    .select();

  if (error) throw error;
  return data.map((r, i) => ({
    id: r.id,
    text: r.rule_text,
    checked: rules[i].checked
  }));
}
