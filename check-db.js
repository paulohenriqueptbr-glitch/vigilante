const supabaseUrl = 'https://zuafvjmjnagnvsbtbulo.supabase.co';
const supabaseAnonKey = 'sb_publishable_04br_d8YhVFkxCsL-NoBMQ_97pw-CmR';

async function getOpenAPISchema() {
  console.log("Fetching PostgREST OpenAPI schema...");
  try {
    const url = `${supabaseUrl}/rest/v1/`;
    const res = await fetch(url, {
      headers: {
        'apikey': supabaseAnonKey,
        'Authorization': `Bearer ${supabaseAnonKey}`
      }
    });
    if (res.status === 200) {
      const data = await res.json();
      console.log("Paths (endpoints):", Object.keys(data.paths));
      console.log("Definitions (schemas):", Object.keys(data.definitions || {}));
      
      // Let's print details of the definitions
      if (data.definitions) {
        for (const [name, def] of Object.entries(data.definitions)) {
          console.log(`\nTable '${name}':`);
          console.log("Columns:", Object.keys(def.properties || {}));
          console.log("Required:", def.required);
        }
      }
    } else {
      console.log(`Error status ${res.status}:`, await res.text());
    }
  } catch (err) {
    console.log("Error:", err.message);
  }
}

getOpenAPISchema();
