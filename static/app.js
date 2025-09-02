document.addEventListener('DOMContentLoaded', () => {
    // --- 전역 변수 및 상태 관리 ---
    let map;
    let userMarker;
    let mobilityMarkers = [];
    let heatmap;
    let currentUserPosition;
    let currentMode = 'return'; // 'return' or 'analysis'

    const dom = {
        loader: document.getElementById('loader'),
        toast: document.getElementById('toast'),
        cardsContainer: document.getElementById('cards'),
        themeButton: document.getElementById('btn-theme'),
        modeButtons: document.querySelectorAll('.mode-btn'),
        analysisControls: document.getElementById('analysis-controls'),
        daySelect: document.getElementById('day-select'),
        hourRange: document.getElementById('hour-range'),
        hourValue: document.getElementById('hour-value'),
        legend: document.getElementById('legend'),
    };

    // --- 초기화 ---
    function initialize() {
        initMap();
        setupEventListeners();
        checkDarkMode();
        updateUIForMode();
    }

    // --- 지도 관련 ---
    function initMap() {
        const mapContainer = document.getElementById('map');
        const mapOption = { center: new kakao.maps.LatLng(37.5665, 126.9780), level: 8 };
        map = new kakao.maps.Map(mapContainer, mapOption);

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(onSuccessGeolocation, onErrorGeolocation);
        } else {
            showToast('이 브라우저는 위치 정보를 지원하지 않습니다.');
        }
    }

    function onSuccessGeolocation(position) {
        currentUserPosition = new kakao.maps.LatLng(position.coords.latitude, position.coords.longitude);
        map.setCenter(currentUserPosition);
        map.setLevel(5);

        if (userMarker) userMarker.setMap(null);
        userMarker = new kakao.maps.Marker({ position: currentUserPosition, title: '현재 위치' });
        userMarker.setMap(map);
        showToast('현재 위치를 확인했습니다.');

        // 수정: 위치 확인 후, 현재 모드가 '스마트 복귀'이면 자동으로 데이터 로드
        if (currentMode === 'return') {
            fetchAndDisplayMobility();
        }
    }

    function onErrorGeolocation(error) {
        showToast('위치 정보를 가져오는 데 실패했습니다.');
    }

    function clearMap() {
        mobilityMarkers.forEach(marker => marker.setMap(null));
        mobilityMarkers = [];
        if (heatmap) heatmap.setMap(null);
    }

    // --- 이벤트 핸들러 ---
    function setupEventListeners() {
        dom.themeButton.addEventListener('click', toggleDarkMode);
        dom.modeButtons.forEach(btn => btn.addEventListener('click', handleModeChange));
        dom.daySelect.addEventListener('change', handleAnalysisParamsChange);
        dom.hourRange.addEventListener('input', () => {
             dom.hourValue.textContent = `${dom.hourRange.value}시`;
        });
        dom.hourRange.addEventListener('change', handleAnalysisParamsChange);
    }
    
    function handleModeChange(e) {
        const selectedMode = e.currentTarget.dataset.mode;
        if (selectedMode === currentMode) return;
        currentMode = selectedMode;
        updateUIForMode();
    }
    
    function handleAnalysisParamsChange() {
        if (currentMode === 'analysis') {
            fetchAndDisplayHeatmap();
        }
    }

    // --- UI 업데이트 ---
    function updateUIForMode() {
        clearMap();
        // 모드 버튼 활성화 상태 업데이트
        dom.modeButtons.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === currentMode);
        });

        if (currentMode === 'return') {
            dom.analysisControls.classList.add('hidden');
            dom.legend.classList.add('hidden');
            if(userMarker) userMarker.setMap(map);
            // 수정: 로직을 간소화하여 위치 정보 유무에 따라 다른 메시지를 보여주도록 변경
            if(currentUserPosition) {
                 fetchAndDisplayMobility();
            } else {
                displayInitialMessage('return_no_location');
            }
        } else { // analysis 모드
            dom.analysisControls.classList.remove('hidden');
            dom.legend.classList.remove('hidden');
            if(userMarker) userMarker.setMap(null);
            fetchAndDisplayHeatmap(); // 모드 변경 시 바로 데이터 요청
        }
    }
    
    function displayInitialMessage(type) {
        const messages = {
            return_no_location: `<div class="empty-hint"><i class="fa-solid fa-location-crosshairs"></i><p>위치 정보를 먼저 확인해주세요.</p></div>`,
            analysis: `<div class="empty-hint"><i class="fa-solid fa-magnifying-glass-chart"></i><p>상단의 필터로<br/>시간대별 수요를 분석해 보세요.</p></div>`,
        }
        dom.cardsContainer.innerHTML = messages[type] || '';
    }

    // --- 데이터 로직: 스마트 복귀 ---
    async function fetchAndDisplayMobility() {
        showLoader(true);
        dom.cardsContainer.innerHTML = '';
        try {
            const lat = currentUserPosition.getLat();
            const lng = currentUserPosition.getLng();
            const response = await fetch(`/api/mobility?lat=${lat}&lng=${lng}`);
            const data = await response.json();
            if (data.error) throw new Error(data.error);

            dom.cardsContainer.innerHTML = data.map(createMobilityCard).join('');
            data.forEach(item => {
                const marker = new kakao.maps.Marker({
                    position: new kakao.maps.LatLng(item.lat, item.lng),
                    title: item.name
                });
                marker.setMap(map);
                mobilityMarkers.push(marker);
            });
        } catch (error) {
            showToast('정보를 가져오는 데 실패했습니다.');
        } finally {
            showLoader(false);
        }
    }

    function createMobilityCard(item) {
        const iconClass = { bus: 'fa-bus-simple', kickboard: 'fa-person-biking', bike: 'fa-bicycle' };
        const detailsHtml = Object.entries(item.details).map(([key, value]) => `<span><strong>${key}:</strong> ${value}</span>`).join('');
        return `
            <div class="card">
                <div class="icon"><i class="fa-solid ${iconClass[item.type]}"></i></div>
                <div class="content">
                    <div class="title">${item.name}</div>
                    <div class="meta">${detailsHtml}</div>
                    <div class="actions"><a href="${item.action_url}" target="_blank">경로 안내 / 앱 열기</a></div>
                </div>
            </div>`;
    }

    // --- 데이터 로직: 수요 분석 ---
    async function fetchAndDisplayHeatmap() {
        showLoader(true);
        clearMap();

        // 현재 위치 정보가 없으면, 사용자에게 요청하고 함수를 종료합니다.
        if (!currentUserPosition) {
            showToast('수요 분석을 위해 현재 위치를 확인해주세요.');
            displayInsight('위치 정보가 없어 수요를 분석할 수 없습니다.');
            showLoader(false);
            return; 
        }

        try {
            const day = dom.daySelect.value;
            const hour = dom.hourRange.value;
            // API 요청 시, 현재 위치의 위도와 경도를 쿼리 파라미터로 추가합니다.
            const lat = currentUserPosition.getLat();
            const lng = currentUserPosition.getLng();
            
            const response = await fetch(`/api/heatmap-data?day=${day}&hour=${hour}&lat=${lat}&lng=${lng}`);
            const data = await response.json();
            if (data.error) throw new Error(data.error);

            if (data.heatmap_data && data.heatmap_data.length > 0) {
                // 수정: 히트맵 라이브러리가 로드되었는지 확인하는 로직 추가
                if (typeof kakao.maps.visualization === 'undefined' || typeof kakao.maps.visualization.Heatmap === 'undefined') {
                    showToast('히트맵 라이브러리를 불러오지 못했습니다.');
                    displayInsight(data.insight); // 인사이트는 보여주되, 히트맵은 그리지 않음
                    return;
                }
                const heatmapData = data.heatmap_data.map(p => new kakao.maps.LatLng(p.lat, p.lng));
                heatmap = new kakao.maps.visualization.Heatmap({
                    map: map, data: heatmapData, radius: 30, opacity: 0.8
                });
            } else {
                showToast('해당 조건에 대한 수요 데이터가 없습니다.');
            }
            displayInsight(data.insight);

        } catch (error) {
            showToast('히트맵 데이터를 가져오는 데 실패했습니다.');
        } finally {
            showLoader(false);
        }
    }

    function displayInsight(insightText) {
        let recommendation = "주요 지점으로 이동하여 대기하는 것을 추천합니다.";
        let icon = "fa-lightbulb";
        let color = "#2962ff"; // 기본 파란색

        if (insightText.includes("집중")) {
            recommendation = "<strong>'수요 집중 지역'</strong>으로 빠르게 이동하여 선점하세요!";
            icon = "fa-bullseye";
            color = "#d84315"; // 강조 주황색
        } else if (insightText.includes("분산")) {
            recommendation = "넓은 범위에서 콜이 발생할 수 있으니, 다음 콜을 받기 좋은 곳에서 대기하세요.";
            icon = "fa-arrows-left-right-to-line";
            color = "#00897b"; // 안정적인 청록색
        } else if (insightText.includes("출근")) {
            recommendation = "<strong>업무지구</strong> 방향의 장거리 콜을 기대할 수 있습니다.";
            icon = "fa-briefcase";
            color = "#37474f"; // 차분한 회색
        } else if (insightText.includes("여가")) {
            recommendation = "단거리 이동 콜이 많을 것으로 예상됩니다.";
            icon = "fa-martini-glass-citrus";
            color = "#28a745"; // 활기찬 녹색
        }

        const insightCardHTML = `
            <div class="insight-card" style="border-left: 5px solid ${color}; padding: 16px; display: flex; align-items: flex-start; gap: 16px;">
                 <i class="fa-solid ${icon}" style="font-size: 28px; color: ${color}; margin-top: 4px; flex-shrink: 0;"></i>
                 <div style="flex-grow: 1;">
                    <div class="title" style="font-size: 16px; font-weight: 700; margin-bottom: 8px;">데이터 분석 인사이트</div>
                    <p class="content" style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6;">${insightText}</p>
                    <div class="suggestion-box" style="background-color: var(--card-bg-subtle, #f1f3f5); padding: 12px; border-radius: 8px; font-size: 14px;">
                        <strong style="color: ${color}; display: block; margin-bottom: 4px;">💡 행동 제안</strong>
                        <p style="margin: 0;">${recommendation}</p>
                    </div>
                 </div>
            </div>
        `;
        dom.cardsContainer.innerHTML = insightCardHTML;

        // 다크 모드일 때 '행동 제안' 박스 배경색 동적 변경
        if (document.body.classList.contains('dark')) {
            const suggestionBox = dom.cardsContainer.querySelector('.suggestion-box');
            if(suggestionBox) {
                suggestionBox.style.backgroundColor = 'var(--card-bg-subtle-dark, #343a40)';
            }
        }
    }

    // --- 유틸리티 ---
    function showLoader(show) { dom.loader.classList.toggle('hidden', !show); }
    function showToast(message, duration = 3000) {
        dom.toast.textContent = message;
        dom.toast.classList.remove('hidden');
        setTimeout(() => dom.toast.classList.add('hidden'), duration);
    }
    function toggleDarkMode() {
        document.body.classList.toggle('dark');
        localStorage.setItem('darkMode', document.body.classList.contains('dark'));
    }
    function checkDarkMode() {
        if (localStorage.getItem('darkMode') === 'true') {
            document.body.classList.add('dark');
        }
    }
    
    // --- 앱 실행 ---
    initialize();
});

