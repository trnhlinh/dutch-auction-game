import fs from 'fs'

const appJs = fs.readFileSync('app.js', 'utf8')
const urlMatch = appJs.match(/const SUPABASE_URL = "([^"]+)"/)
const keyMatch = appJs.match(/const SUPABASE_ANON_KEY = "([^"]+)"/)

if (urlMatch && keyMatch) {
    const url = urlMatch[1]
    const key = keyMatch[1]
    
    async function run() {
        const res = await fetch(`${url}/rest/v1/auction_state?id=eq.1`, {
            method: 'PATCH',
            headers: {
                'apikey': key,
                'Authorization': `Bearer ${key}`,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify({ status: 'pending', clearing_price: null })
        })
        const data = await res.json()
        console.log("Status:", res.status)
        console.log("Data:", JSON.stringify(data, null, 2))
    }
    run()
} else {
    console.log("Keys not found")
}
