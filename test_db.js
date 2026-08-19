import { createClient } from '@supabase/supabase-js'

// Need to read env vars or hardcoded keys from app.js
import fs from 'fs'
const appJs = fs.readFileSync('app.js', 'utf8')
const supabaseUrlMatch = appJs.match(/supabaseUrl = '([^']+)'/)
const supabaseKeyMatch = appJs.match(/supabaseKey = '([^']+)'/)

if (supabaseUrlMatch && supabaseKeyMatch) {
    const supabase = createClient(supabaseUrlMatch[1], supabaseKeyMatch[1])
    async function run() {
        const { data, error } = await supabase.from('auction_state').update({ status: 'pending', clearing_price: null }).eq('id', 1)
        console.log("Error:", error)
        console.log("Data:", data)
    }
    run()
} else {
    console.log("Could not find keys")
}
