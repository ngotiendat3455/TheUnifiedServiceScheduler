# cURL API Verification Guide — The Unified Service Scheduler

Base URL: `http://localhost:3001/api/v1`

## 1. Health & Observability
```bash
curl -i http://localhost:3001/api/v1/health
curl -s http://localhost:3001/api/v1/metrics | jq .
```

## 2. Login (Obtain Bearer Token & HttpOnly Cookie)
```bash
# Customer (Minh Nguyen — owns Honda CR-V ICE & VinFast VF8 EV)
curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"minh.nguyen@example.com","password":"Password@123"}'

# Workshop Manager (Hung Tran — HCM_Q7)
curl -s -X POST http://localhost:3001/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"hung.tran@keyloop-demo.vn","password":"Password@123"}'
```

Export the returned `accessToken`:
```bash
export TOKEN="<paste_jwt_here>"
```

## 3. Master Catalog & Real-Time Availability
```bash
curl -s http://localhost:3001/api/v1/dealerships
curl -s "http://localhost:3001/api/v1/service-types?powertrain=EV"

curl -s "http://localhost:3001/api/v1/availability?dealershipId=<Q7_ID>&serviceTypeId=<MAINT_MAJOR_40K_ID>&date=2026-12-05"
```

## 4. Create & Cancel Appointment (ACID Lock + Instant Release)
```bash
curl -i -X POST http://localhost:3001/api/v1/appointments \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "dealershipId": "<Q7_ID>",
    "vehicleId": "<CRV_ID>",
    "serviceTypeId": "<MAINT_MAJOR_40K_ID>",
    "startTime": "2026-12-05T02:00:00.000Z",
    "customerNotes": "40,000 km service"
  }'

curl -i -X PATCH http://localhost:3001/api/v1/appointments/<APPT_ID>/cancel \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Rescheduling"}'
```

## 5. Conversational AI Chat (Two-Turn Confirmation Gate)
```bash
# Turn 1: Consultation + Availability check (no DB booking written yet)
curl -s -X POST http://localhost:3001/api/v1/chat/messages \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"Xe CR-V của anh đi gần 4 vạn km rồi, ngày 2026-12-05 Quận 7 lúc 09:00 còn chỗ không?"}'

# Turn 2: Explicit confirmation -> commits CONFIRMED (AI_CHAT)
curl -s -X POST http://localhost:3001/api/v1/chat/messages \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"OK chốt giúp anh lúc 09:00 nhé"}'
```
