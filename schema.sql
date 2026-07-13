-- SUPABASE POSTGRESQL SCHEMA FOR PROP FIRM SAAS

-- 1. Enable UUID generation extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. Profiles Table (Linked to Supabase Auth)
CREATE TABLE public.profiles (
    id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
    username TEXT UNIQUE,
    email TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for Profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own profile." 
    ON public.profiles FOR SELECT 
    USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile." 
    ON public.profiles FOR UPDATE 
    USING (auth.uid() = id);

-- Trigger to automatically create profile on Auth Signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, username, email)
  VALUES (new.id, new.raw_user_meta_data->>'username', new.email);
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- 3. Challenges Table
CREATE TABLE public.challenges (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    name TEXT DEFAULT 'My Challenge' NOT NULL,
    starting_balance NUMERIC(12, 2) DEFAULT 8000.00 NOT NULL,
    current_balance NUMERIC(12, 2) DEFAULT 8000.00 NOT NULL,
    phase INT DEFAULT 1 NOT NULL,
    daily_drawdown_percent NUMERIC(4, 2) DEFAULT 4.00 NOT NULL,
    max_drawdown_percent NUMERIC(4, 2) DEFAULT 10.00 NOT NULL,
    target_percent NUMERIC(4, 2) DEFAULT 8.00 NOT NULL,
    commission_per_lot NUMERIC(6, 2) DEFAULT 7.00 NOT NULL,
    strategy TEXT DEFAULT 'controlled' NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for Challenges
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage their own challenges."
    ON public.challenges FOR ALL
    USING (auth.uid() = user_id);


-- 4. Trades Table
CREATE TABLE public.trades (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    challenge_id UUID REFERENCES public.challenges(id) ON DELETE CASCADE NOT NULL,
    date TEXT NOT NULL, -- Format: "MM/DD" for visual rendering
    raw_date DATE DEFAULT CURRENT_DATE NOT NULL, -- Format: "YYYY-MM-DD"
    pair TEXT NOT NULL,
    session TEXT NOT NULL,
    direction TEXT NOT NULL, -- "BUY" or "SELL"
    lots NUMERIC(6, 2) NOT NULL,
    risk NUMERIC(10, 2) NOT NULL,
    sl_pips NUMERIC(6, 2) DEFAULT 0.00,
    result TEXT NOT NULL, -- "Win", "Loss", "BE"
    pl NUMERIC(12, 2) NOT NULL, -- Gross P/L
    commission NUMERIC(10, 2) NOT NULL,
    net_pl NUMERIC(12, 2) NOT NULL,
    setup TEXT NOT NULL,
    grade TEXT NOT NULL,
    emotion_before TEXT NOT NULL,
    tags TEXT[] DEFAULT '{}'::TEXT[],
    post_review JSONB, -- Stores notes, checklistPlan, earlyEntry, mistakes, emotions
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for Trades
ALTER TABLE public.trades ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage trades of their own challenges."
    ON public.trades FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.challenges
            WHERE public.challenges.id = public.trades.challenge_id
            AND public.challenges.user_id = auth.uid()
        )
    );


-- 5. Daily Discipline Rules Table
CREATE TABLE public.daily_rules (
    id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
    challenge_id UUID REFERENCES public.challenges(id) ON DELETE CASCADE NOT NULL,
    text TEXT NOT NULL,
    checked BOOLEAN DEFAULT false NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for Daily Rules
ALTER TABLE public.daily_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage rules of their own challenges."
    ON public.daily_rules FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.challenges
            WHERE public.challenges.id = public.daily_rules.challenge_id
            AND public.challenges.user_id = auth.uid()
        )
    );
