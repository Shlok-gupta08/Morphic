#!/bin/bash
# ============================================================
# Morphic - macOS Startup Script
# ============================================================

# Navigate to the script's directory
cd "$(dirname "$0")"

echo "Starting Morphic Development Server..."
npm run dev &
DEV_PID=$!

# Function to clean up on exit
cleanup() {
    echo ""
    echo "Stopping Morphic..."
    kill $DEV_PID 2>/dev/null
    exit
}
trap cleanup SIGINT SIGTERM EXIT

echo "Waiting for server to start at http://localhost:5173..."
while ! curl -s -o /dev/null http://localhost:5173; do
    sleep 1
done

echo "Morphic is running! Opening in browser..."
open "http://localhost:5173"

# Keep script running to show logs and capture Ctrl+C
wait $DEV_PID
