import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://morwpqpviphxhtsubxdx.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1vcndwcXB2aXBoeGh0c3VieGR4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM5NDQ3OTEsImV4cCI6MjA5OTUyMDc5MX0.TDguvZpugPNVvdUUr0hBUbvyx6fve79cQlmcYqo1hi8';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
