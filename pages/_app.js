import '../styles/globals.css';
import { useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';

function MyApp({ Component, pageProps }) {
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, _session) => {
        // Handle session changes if needed
      }
    );
    return () => {
      subscription?.unsubscribe();
    };
  }, []);

  return <Component {...pageProps} />;
}

export default MyApp;
