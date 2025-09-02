from flask import Flask, render_template, jsonify, request
import random
import time

app = Flask(__name__, static_folder='static', template_folder='templates')

# --- Mock 데이터 (실제 DB와 API 응답을 시뮬레이션) ---

# 1. 스마트 복귀용 이동수단 Mock 데이터
MOBILITY_DATA = {
    "buses": [
        {"id": "bus1", "name": "N62 심야버스", "line": "N62", "arrival_info": "5분 뒤 도착"},
        {"id": "bus2", "name": "N13 심야버스", "line": "N13", "arrival_info": "8분 뒤 도착"},
        {"id": "bus3", "name": "N26 심야버스", "line": "N26", "arrival_info": "12분 뒤 도착"},
    ],
    "kickboards": [
        {"id": "kick1", "name": "씽씽 킥보드", "company": "XingXing", "fee_info": "기본료 1,200원 + 분당 180원", "deep_link": "xingxing://"},
        {"id": "kick2", "name": "킥고잉", "company": "Kickgoing", "fee_info": "기본료 1,500원 + 분당 150원", "deep_link": "kickgoing://"},
    ],
    "bikes": [
        {"id": "bike1", "name": "따릉이", "company": "SeoulBike", "fee_info": "1시간 1,000원", "deep_link": "seoulbike://"},
    ]
}

# 2. 데이터 분석용 수요 예측 히트맵 Mock 데이터
# 구조: {요일: {시간: [{"lat":..., "lng":..., "weight":...}, ...]}}
HEATMAP_DATA = {
    "금": {
        "22": [
            # 강남역, 홍대입구에 수요 집중
            {"lat": 37.498, "lng": 127.028, "weight": 0.9},
            {"lat": 37.556, "lng": 126.924, "weight": 0.8},
            {"lat": 37.500, "lng": 127.030, "weight": 0.7},
            {"lat": 37.555, "lng": 126.922, "weight": 0.6},
            {"lat": 37.583, "lng": 127.000, "weight": 0.4}, # 종로
        ]
    },
    "토": {
        "15": [
            # 여의도, 잠실에 수요 분산
            {"lat": 37.525, "lng": 126.925, "weight": 0.7}, # 여의도
            {"lat": 37.514, "lng": 127.106, "weight": 0.8}, # 잠실
            {"lat": 37.512, "lng": 127.100, "weight": 0.6},
        ]
    },
    "월": {
        "08": [
            # 여의도, 강남, 판교 출근 수요
            {"lat": 37.525, "lng": 126.925, "weight": 0.8}, # 여의도
            {"lat": 37.498, "lng": 127.028, "weight": 0.7}, # 강남
            {"lat": 37.394, "lng": 127.111, "weight": 0.9}, # 판교
        ]
    }
}
# --- // Mock 데이터 ---

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/mobility')
def get_mobility_options():
    """스마트 복귀 기능: 주변 이동수단 정보를 반환하는 API"""
    try:
        user_lat = float(request.args.get('lat'))
        user_lng = float(request.args.get('lng'))
        time.sleep(1.5) # 인위적인 로딩 시간
        response_data = []

        # 각 이동수단 타입별로 하나씩 무작위로 선택하여 추가
        bus = random.choice(MOBILITY_DATA["buses"])
        kickboard = random.choice(MOBILITY_DATA["kickboards"])
        bike = random.choice(MOBILITY_DATA["bikes"])

        # 버스 정보 추가
        response_data.append({
            "type": "bus", "name": bus["name"],
            "lat": user_lat + random.uniform(0.001, 0.003),
            "lng": user_lng + random.uniform(0.001, 0.003),
            "details": {"노선": bus["line"], "도착 정보": bus["arrival_info"], "도보 거리": f"{random.randint(3, 7)}분"},
            "action_url": f"kakaomap://route?ep={user_lat},{user_lng}&by=PUBLICTRANSIT"
        })
        # 킥보드 정보 추가
        response_data.append({
            "type": "kickboard", "name": kickboard["name"],
            "lat": user_lat - random.uniform(0.0005, 0.0015),
            "lng": user_lng - random.uniform(0.0005, 0.0015),
            "details": {"예상 요금": kickboard["fee_info"], "도보 거리": f"{random.randint(1, 4)}분"},
            "action_url": kickboard["deep_link"]
        })
        # 자전거 정보 추가
        response_data.append({
            "type": "bike", "name": bike["name"],
            "lat": user_lat + random.uniform(-0.001, 0.001),
            "lng": user_lng + random.uniform(-0.001, 0.001),
            "details": {"이용 요금": bike["fee_info"], "도보 거리": f"{random.randint(2, 5)}분"},
            "action_url": bike["deep_link"]
        })
        return jsonify(response_data)
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/api/heatmap-data')
def get_heatmap_data():
    """데이터 분석 기능: 사용자의 위치 주변에 동적으로 수요 예측 히트맵 데이터를 생성하여 반환하는 API"""
    try:
        day = request.args.get('day', '금')
        hour = request.args.get('hour', '22')
        # 프론트엔드로부터 사용자 위치를 받습니다. 없으면 서울 시청을 기본값으로 사용합니다.
        user_lat = float(request.args.get('lat', 37.5665))
        user_lng = float(request.args.get('lng', 126.9780))
        time.sleep(1.0)

        # 고정된 데이터 대신, 사용자 위치 주변에 동적으로 데이터 포인트를 생성합니다.
        heatmap_points = []
        num_points = random.randint(15, 40) # 생성할 데이터 포인트의 수
        for _ in range(num_points):
            # 사용자 위치를 중심으로 약 1.5km 반경 내에 무작위로 점을 찍습니다.
            point_lat = user_lat + random.uniform(-0.015, 0.015)
            point_lng = user_lng + random.uniform(-0.015, 0.015)
            heatmap_points.append({"lat": point_lat, "lng": point_lng})

        # 기존 인사이트 로직은 유지하되, 일반적인 경우에 대한 메시지를 추가합니다.
        insight = f"{day}요일 {hour}시에는 사용자 위치 주변으로 분산된 수요가 예상됩니다."
        if day == "금" and hour == "22":
            insight = "금요일 밤에는 유흥가 주변에 귀가 수요가 집중되는 패턴을 보입니다."
        elif day == "토" and hour == "15":
            insight = "토요일 오후에는 쇼핑몰 및 공원 주변의 여가 활동 수요가 높습니다."
        elif day == "월" and hour == "08":
            insight = "월요일 아침에는 주요 업무지구로의 출근 수요가 가장 높게 나타납니다."

        return jsonify({"heatmap_data": heatmap_points, "insight": insight})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True)

