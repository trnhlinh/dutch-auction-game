const SUPABASE_URL = "https://ihbuftbfdjqteomycxcq.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImloYnVmdGJmZGpxdGVvbXljeGNxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcxNTUyMTYsImV4cCI6MjEwMjczMTIxNn0.I9ch_xM1o583TNfo65Pedtkb_TKMUk4o7LodX6m35fk";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const TOTAL_SUPPLY = 100;

function formatMoney(amount) {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

// ----- PLAYER LOGIC -----
export async function initPlayerApp() {
    const elStatusBanner = document.getElementById('status-banner');
    const elBiddingSection = document.getElementById('bidding-section');
    const elWaitingSection = document.getElementById('waiting-section');
    const elResultSection = document.getElementById('result-section');
    const elMyBidsSection = document.getElementById('my-bids-section');
    const elMyBidsList = document.getElementById('my-bids-list');
    
    const elResultTitle = document.getElementById('result-title');
    const elResultDesc = document.getElementById('result-desc');
    const elResultClearingPrice = document.getElementById('result-clearing-price');
    const elResultBox = document.getElementById('result-box');
    const elResultBoxLabel = document.getElementById('result-box-label');
    
    let currentStudentId = '';
    let currentPlayerName = '';
    let subscribedStudentIds = new Set();
    let hasFiredConfetti = false;
    
    try {
        currentStudentId = localStorage.getItem('student_id') || '';
        currentPlayerName = localStorage.getItem('player_name') || '';
    } catch(e) { console.warn('LocalStorage blocked', e); }

    function subscribeToBids(studentId) {
        if (!studentId || subscribedStudentIds.has(studentId)) return;
        subscribedStudentIds.add(studentId);
        db.channel(`public:my_bids_${studentId}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'bids', filter: `student_id=eq.${studentId}` }, async () => {
              await loadMyBids();
          }).subscribe();
    }
    
    let auctionState = 'open';
    let clearingPrice = null;
    let myBids = [];

    // Pre-fill inputs
    if (currentStudentId) document.getElementById('player-student-id').value = currentStudentId;
    if (currentPlayerName) document.getElementById('player-name').value = currentPlayerName;

    async function loadState() {
        const { data } = await db.from('auction_state').select('*').eq('id', 1).single();
        if (data) {
            auctionState = data.status;
            clearingPrice = data.clearing_price;
            await loadMyBids();
            if (currentStudentId) subscribeToBids(currentStudentId);
        }
    }

    db.channel('public:auction_state')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'auction_state' }, async payload => {
          auctionState = payload.new.status;
          clearingPrice = payload.new.clearing_price;
          await updateUI();
      })
      .subscribe();

    async function loadMyBids() {
        if (!currentStudentId) {
            myBids = [];
            updateUI();
            return;
        }
        const { data } = await db.from('bids').select('*').eq('student_id', currentStudentId).order('created_at', { ascending: false });
        myBids = data || [];
        updateUI();
    }

    async function updateUI() {
        const totalMyShares = myBids.reduce((acc, curr) => acc + curr.shares, 0);

        // Update Banner
        if (auctionState === 'closed') {
            elStatusBanner.className = 'text-center text-sm uppercase tracking-wider py-2 mb-8 bg-brand-rose/10 text-brand-rose border border-brand-rose/30 font-bold rounded transition-colors duration-500';
            elStatusBanner.innerText = 'ĐẤU GIÁ ĐÃ KẾT THÚC';
            elBiddingSection.classList.add('hidden');
            elResultSection.classList.remove('hidden');

            let hasWon = false;
            let totalWonShares = 0;
            let myWonBids = [];
            
            // To calculate exact won shares, we must simulate the allocation just like the host
            const { data: allBidsData } = await db.from('bids').select('*').order('price', { ascending: false }).order('created_at', { ascending: true });
            const allBids = allBidsData || [];
            
            let sharesAvailable = TOTAL_SUPPLY;
            for (let bid of allBids) {
                if (bid.price > clearingPrice) {
                    let granted = Math.min(bid.shares, sharesAvailable);
                    bid.won_shares = granted;
                    sharesAvailable -= granted;
                } else if (bid.price === clearingPrice) {
                    if (sharesAvailable > 0) {
                        let granted = Math.min(bid.shares, sharesAvailable);
                        bid.won_shares = granted;
                        sharesAvailable -= granted;
                    } else {
                        bid.won_shares = 0;
                    }
                } else {
                    bid.won_shares = 0;
                }
            }

            myBids.forEach(myBid => {
                const globalBid = allBids.find(b => b.id === myBid.id);
                if (globalBid && globalBid.won_shares > 0) {
                    hasWon = true;
                    totalWonShares += globalBid.won_shares;
                    myWonBids.push(globalBid);
                }
            });
            
            elResultClearingPrice.innerText = formatMoney(clearingPrice) + 'đ';

            if (hasWon) {
                elResultTitle.innerHTML = '🎉 ĐẤU GIÁ<br><span class="whitespace-nowrap">THÀNH CÔNG!</span>';
                elResultDesc.innerHTML = `Bạn đã mua thành công <strong>${totalWonShares} bó</strong> với giá <strong>${formatMoney(clearingPrice)}</strong>/bó.`;
                elResultBox.className = 'border p-8 rounded-lg relative bg-brand-green/20 border-brand-green text-brand-green';
                if (elResultBoxLabel) elResultBoxLabel.className = 'absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-cream px-4 text-xs uppercase tracking-wider font-semibold text-brand-green';
                if (elResultClearingPrice) elResultClearingPrice.className = 'font-serif text-5xl mt-2 text-brand-green';
                
                if (!hasFiredConfetti && typeof confetti === 'function') {
                    confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
                    hasFiredConfetti = true;
                }
            } else {
                elResultTitle.innerHTML = '😢 ĐẤU GIÁ<br><span class="whitespace-nowrap">KHÔNG THÀNH CÔNG</span>';
                elResultDesc.innerText = `Giá chốt phiên là ${formatMoney(clearingPrice)}đ/bó. Không lệnh nào của bạn đạt mức giá này.`;
                elResultBox.className = 'border p-8 rounded-lg relative bg-brand-rose/20 border-brand-rose text-brand-rose';
                if (elResultBoxLabel) elResultBoxLabel.className = 'absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-cream px-4 text-xs uppercase tracking-wider font-semibold text-brand-rose';
                if (elResultClearingPrice) elResultClearingPrice.className = 'font-serif text-5xl mt-2 text-brand-rose';
            }
        } else if (auctionState === 'pending') {
            hasFiredConfetti = false;
            elStatusBanner.className = 'text-center text-sm uppercase tracking-wider py-2 mb-8 bg-gray-500/10 text-gray-500 border border-gray-500/30 font-bold rounded transition-colors duration-500';
            elStatusBanner.innerText = 'CHƯA MỞ ĐẤU GIÁ';
            elBiddingSection.classList.remove('hidden');
            elResultSection.classList.add('hidden');
        } else {
            hasFiredConfetti = false;
            elStatusBanner.className = 'text-center text-sm uppercase tracking-wider py-2 mb-8 bg-brand-green/10 text-brand-green border border-brand-green/30 font-bold rounded transition-colors duration-500';
            elStatusBanner.innerText = 'ĐANG MỞ ĐẤU GIÁ';
            if (totalMyShares >= 5) {
                elBiddingSection.classList.add('hidden');
            } else {
                elBiddingSection.classList.remove('hidden');
                document.getElementById('player-shares').max = 5 - totalMyShares;
            }
            elResultSection.classList.add('hidden');
        }

        // Render My Bids List
        if (myBids.length > 0) {
            elMyBidsSection.classList.remove('hidden');
            elMyBidsList.innerHTML = '';
            myBids.forEach(bid => {
                const isWinner = auctionState === 'closed' && clearingPrice !== null && bid.price >= clearingPrice;
                const isLoser = auctionState === 'closed' && clearingPrice !== null && bid.price < clearingPrice;
                
                let styleClass = 'bg-brand-cream border border-brand-rose/30 p-4 rounded-lg flex justify-between items-center';
                if (isWinner) styleClass = 'bg-[#E6F4EA] border border-[#34A853] p-4 rounded-lg flex justify-between items-center opacity-100';
                if (isLoser) styleClass = 'bg-brand-cream/50 border border-brand-rose/30 p-4 rounded-lg flex justify-between items-center opacity-50 grayscale';

                elMyBidsList.innerHTML += `
                    <div class="${styleClass}">
                        <div>
                            <p class="text-xs uppercase tracking-wider text-brand-rose font-medium">Giá đặt</p>
                            <p class="font-sans font-bold text-lg text-brand-dark">${formatMoney(bid.price)}</p>
                        </div>
                        <div class="text-right">
                            <p class="text-xs uppercase tracking-wider text-brand-rose font-medium">Số lượng</p>
                            <p class="font-serif font-bold text-2xl text-brand-green">${bid.shares} bó</p>
                        </div>
                        ${auctionState === 'open' ? `<button data-id="${bid.id}" class="btn-delete-bid text-brand-rose hover:text-[#DC2626] ml-4">✕</button>` : ''}
                    </div>
                `;
            });

            // Add delete event listeners
            document.querySelectorAll('.btn-delete-bid').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    if (auctionState === 'pending') return;
                    if (auctionState !== 'open') {
                        alert('Phiên đấu giá đã kết thúc, không thể xóa lệnh!'); return;
                    }
                    const id = e.target.getAttribute('data-id');
                    if (confirm('Bạn có chắc chắn muốn hủy lệnh này?')) {
                        await db.from('bids').delete().eq('id', id);
                        await loadMyBids(); // Refresh manually for immediate UI response
                    }
                });
            });
        } else {
            elMyBidsSection.classList.add('hidden');
        }
    }

    const btnSubmit = document.getElementById('btn-submit-bid');
    
    // Auto-load history when they type MSV (if they lost localStorage)
    const inputStudentId = document.getElementById('player-student-id');
    if (inputStudentId) {
        inputStudentId.addEventListener('blur', async () => {
            const typedId = inputStudentId.value.trim();
            if (typedId && typedId !== currentStudentId) {
                currentStudentId = typedId;
                localStorage.setItem('student_id', currentStudentId);
                await loadMyBids();
                // Subscribe to real-time updates for this new MSV
                subscribeToBids(currentStudentId);
            }
        });
    }

    // Inline price formatter
    const inputPrice = document.getElementById('player-price');
    if (inputPrice) {
        inputPrice.addEventListener('input', (e) => {
            let rawValue = e.target.value.replace(/\D/g, '');
            if (rawValue === '') {
                e.target.value = '';
            } else {
                e.target.value = new Intl.NumberFormat('vi-VN').format(parseInt(rawValue, 10));
            }
        });
    }

    if (btnSubmit) {
        btnSubmit.addEventListener('click', async () => {
            const name = document.getElementById('player-name').value.trim().replace(/</g, "&lt;").replace(/>/g, "&gt;");
            const studentId = document.getElementById('player-student-id').value.trim().replace(/</g, "&lt;").replace(/>/g, "&gt;");
            const shares = parseInt(document.getElementById('player-shares').value);
            
            const priceRaw = document.getElementById('player-price').value.replace(/\D/g, '');
            const price = parseFloat(priceRaw);

            if (!name || !studentId || isNaN(shares) || isNaN(price)) {
                alert('Vui lòng điền đủ thông tin hợp lệ'); return;
            }
            if (shares <= 0 || price <= 0) {
                alert('Số lượng và giá đặt phải lớn hơn 0'); return;
            }
            if (auctionState === 'pending') {
                alert('Phiên đấu giá chưa bắt đầu!'); return;
            }
            if (auctionState !== 'open') {
                alert('Phiên đấu giá đã kết thúc, không thể đặt lệnh mới!'); return;
            }
            
            const totalMyShares = myBids.reduce((acc, curr) => acc + curr.shares, 0);
            if (totalMyShares + shares > 5) {
                alert(`Bạn chỉ có thể mua tối đa 5 bó. Bạn đã đặt ${totalMyShares} bó.`); return;
            }

            btnSubmit.disabled = true;
            btnSubmit.innerText = 'ĐANG GỬI...';

            try {
                try {
                    localStorage.setItem('student_id', studentId);
                    localStorage.setItem('player_name', name);
                } catch(e) { console.warn('LocalStorage blocked', e); }
                currentStudentId = studentId;

                const { error } = await db.from('bids').insert({
                    nickname: name,
                    student_id: studentId,
                    price: price,
                    shares: shares
                });

                if (error) {
                    alert('Có lỗi xảy ra từ máy chủ: ' + error.message);
                } else {
                    // If this is the first bid, we need to subscribe to the channel now
                    if (myBids.length === 0) {
                        subscribeToBids(studentId);
                    }
                    await loadMyBids();
                    document.getElementById('player-shares').value = 1;
                }
            } catch (err) {
                alert('Lỗi trình duyệt: ' + err.message);
            } finally {
                btnSubmit.disabled = false;
                btnSubmit.innerText = 'ĐẶT LỆNH ĐẤU GIÁ';
            }
        });
    }

    await loadState();
}

// ----- HOST LOGIC -----
export async function initHostApp() {
    const elBidsList = document.getElementById('host-bids-list');
    let auctionState = 'open';
    let clearingPrice = null;
    let bids = [];
    let latestBidId = null;

    async function loadData() {
        const { data: stateData } = await db.from('auction_state').select('*').eq('id', 1).single();
        if (stateData) {
            auctionState = stateData.status;
            clearingPrice = stateData.clearing_price;
        }

        const { data: bidsData } = await db.from('bids').select('*').order('price', { ascending: false }).order('created_at', { ascending: true });
        bids = bidsData || [];
        renderHost();
    }



    db.channel('public:bids')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bids' }, async (payload) => {
          if (payload.eventType === 'INSERT') {
              latestBidId = payload.new.id;
          }
          const { data: bidsData } = await db.from('bids').select('*').order('price', { ascending: false }).order('created_at', { ascending: true });
          bids = bidsData || [];
          renderHost();
          
          if (latestBidId) {
              const currentId = latestBidId;
              setTimeout(() => {
                  if (latestBidId === currentId) latestBidId = null;
                  const el = document.getElementById(`bid-${currentId}`);
                  if (el) el.classList.remove('fomo-active');
              }, 2000);
          }
      })
      .subscribe();
      
    // Listen to state changes to sync multiple hosts if needed
    db.channel('public:auction_state_host')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'auction_state' }, payload => {
          auctionState = payload.new.status;
          clearingPrice = payload.new.clearing_price;
          renderHost();
      })
      .subscribe();

    function renderHost() {
        const totalDemand = bids.reduce((acc, curr) => acc + curr.shares, 0);
        const uniqueInvestorsCount = new Set(bids.map(bid => bid.student_id)).size;
        document.getElementById('host-bid-count').innerText = uniqueInvestorsCount;
        document.getElementById('host-total-demand').innerText = totalDemand;

        const btnStart = document.getElementById('btn-start-auction');
        const btnClose = document.getElementById('btn-close-auction');
        const btnReset = document.getElementById('btn-reset-auction');
        
        if (btnStart && btnClose && btnReset) {
            if (auctionState === 'pending') {
                btnStart.classList.remove('hidden');
                btnClose.classList.add('hidden');
                btnReset.classList.add('hidden');
            } else if (auctionState === 'open') {
                btnStart.classList.add('hidden');
                btnClose.classList.remove('hidden');
                btnReset.classList.remove('hidden');
            } else {
                btnStart.classList.add('hidden');
                btnClose.classList.add('hidden');
                btnReset.classList.remove('hidden');
            }
        }

        elBidsList.innerHTML = '';
        bids.forEach(bid => {
            const card = document.createElement('div');
            card.id = `bid-${bid.id}`;
            let fomoClass = (bid.id === latestBidId && auctionState === 'open') ? ' fomo-active' : '';
            card.className = 'bg-[#1a1816] border border-brand-green/30 p-5 rounded-lg transition-all duration-500 relative overflow-hidden group hover:border-brand-pink/50' + fomoClass;
            
            if (auctionState === 'closed' && clearingPrice !== null) {
                if (bid.price >= clearingPrice) {
                    card.className = 'bg-brand-green border border-brand-green p-5 rounded-lg transition-all duration-500 relative overflow-hidden scale-[1.02] shadow-[0_0_20px_rgba(74,94,66,0.4)]';
                    card.innerHTML = `
                        <div class="absolute inset-0 bg-white/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                        <h4 class="text-white font-serif text-2xl mb-1">${bid.nickname}</h4>
                        <div class="text-brand-cream text-2xl font-bold font-sans">${formatMoney(bid.price)}</div>
                        <p class="text-brand-pink text-sm uppercase tracking-wider mt-3">KL: ${bid.shares} bó</p>
                    `;
                } else {
                    card.className = 'bg-black/40 border border-brand-green/10 p-5 rounded-lg opacity-40 transition-all duration-500 relative overflow-hidden';
                    card.innerHTML = `
                        <h4 class="text-brand-rose/50 font-serif text-2xl mb-1 line-through">${bid.nickname}</h4>
                        <div class="text-brand-rose/50 text-2xl font-bold font-sans">${formatMoney(bid.price)}</div>
                        <p class="text-brand-rose/40 text-sm uppercase tracking-wider mt-3">KL: ${bid.shares} bó</p>
                    `;
                }
            } else {
                card.innerHTML = `
                    <div class="absolute inset-0 bg-brand-green/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                    <h4 class="text-brand-cream font-serif text-2xl mb-1">${bid.nickname}</h4>
                    <div class="text-brand-green text-3xl font-light font-sans tracking-tight">??? VNĐ</div>
                    <p class="text-brand-rose text-sm uppercase tracking-wider mt-3 font-medium">KL: ${bid.shares} bó</p>
                `;
            }
            elBidsList.appendChild(card);
        });

        if (auctionState === 'closed') {
            document.getElementById('host-result-section').classList.remove('hidden');
            document.getElementById('host-clearing-price').innerText = formatMoney(clearingPrice);
            
            let sharesAvailable = TOTAL_SUPPLY;
            const winners = [];
            
            for (let bid of bids) {
                if (bid.price > clearingPrice) {
                    let granted = Math.min(bid.shares, sharesAvailable);
                    bid.won_shares = granted;
                    sharesAvailable -= granted;
                    winners.push(bid);
                } else if (bid.price === clearingPrice) {
                    if (sharesAvailable > 0) {
                        let granted = Math.min(bid.shares, sharesAvailable);
                        bid.won_shares = granted;
                        sharesAvailable -= granted;
                        winners.push(bid);
                    } else {
                        bid.won_shares = 0;
                    }
                } else {
                    bid.won_shares = 0;
                }
            }

            const totalSharesSold = winners.reduce((acc, b) => acc + b.won_shares, 0);
            const capitalRaised = totalSharesSold * clearingPrice;
            document.getElementById('host-capital-raised').innerText = formatMoney(capitalRaised) + 'đ';
            
            const consumerSurplus = winners.reduce((acc, b) => acc + (b.price - clearingPrice) * b.won_shares, 0);
            document.getElementById('host-consumer-surplus').innerText = formatMoney(consumerSurplus) + 'đ';
            
            const tbody = document.querySelector('#winners-table tbody');
            tbody.innerHTML = '';
            winners.forEach(winner => {
                if(winner.won_shares === 0) return;
                tbody.innerHTML += `
                    <tr class="hover:bg-brand-pink/10 transition-colors">
                        <td class="p-4 text-brand-dark font-medium">${winner.nickname}</td>
                        <td class="p-4 text-brand-dark">${formatMoney(winner.price)}</td>
                        <td class="p-4 text-brand-dark text-center font-bold">${winner.won_shares}</td>
                        <td class="p-4 text-brand-green font-bold text-right">${formatMoney(winner.won_shares * clearingPrice)}</td>
                    </tr>
                `;
            });
        } else {
            document.getElementById('host-result-section').classList.add('hidden');
        }
    }

    const btnClose = document.getElementById('btn-close-auction');
    if (btnClose) {
        btnClose.addEventListener('click', async () => {
            if(bids.length === 0) return alert('Chưa có lệnh nào, không thể chốt!');
            if (!confirm('Chốt sổ phiên đấu giá?')) return;

            let cumulative = 0;
            let cPrice = bids[0].price; // default to highest if supply is never reached

            for(let bid of bids) {
                cumulative += bid.shares;
                cPrice = bid.price;
                if (cumulative >= TOTAL_SUPPLY) {
                    break;
                }
            }

            const { error } = await db.from('auction_state').update({ status: 'closed', clearing_price: cPrice }).eq('id', 1);
            if (error) {
                alert('Lỗi: ' + error.message);
                return;
            }
            auctionState = 'closed';
            clearingPrice = cPrice;
            renderHost();
        });
    }

    const btnStart = document.getElementById('btn-start-auction');
    if (btnStart) {
        btnStart.addEventListener('click', async () => {
            if (!confirm('Bạn có chắc chắn muốn BẮT ĐẦU phiên đấu giá?')) return;
            const { error } = await db.from('auction_state').update({ status: 'open', clearing_price: null }).eq('id', 1);
            if (error) {
                alert('Lỗi: ' + error.message);
                return;
            }
            auctionState = 'open';
            clearingPrice = null;
            renderHost();
        });
    }

    const btnReset = document.getElementById('btn-reset-auction');
    if (btnReset) {
        btnReset.addEventListener('click', async () => {
            const code = prompt('Gõ chữ RESET để xác nhận xóa toàn bộ dữ liệu:');
            if(code !== 'RESET') return;
            
            // Delete all bids (without UUID limitation, since we're admin essentially)
            const { data } = await db.from('bids').select('id');
            const ids = data.map(d => d.id);
            if (ids.length > 0) {
                // simple batch delete
                for (let i = 0; i < ids.length; i += 100) {
                    const chunk = ids.slice(i, i + 100);
                    await db.from('bids').delete().in('id', chunk);
                }
            }
            
            const { error } = await db.from('auction_state').update({ status: 'pending', clearing_price: null }).eq('id', 1);
            if (error) {
                alert('Lỗi DB: ' + error.message);
                return;
            }
            auctionState = 'pending';
            clearingPrice = null;
            renderHost();
            alert('Đã reset dữ liệu thành công!');
        });
    }
    
    const btnCloseResult = document.getElementById('btn-close-result');
    if (btnCloseResult) {
        btnCloseResult.addEventListener('click', () => {
            document.getElementById('host-result-section').classList.add('hidden');
        });
    }

    await loadData();
}
