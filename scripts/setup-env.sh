#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

FARO_URL="https://faro-collector-prod-us-central-0.grafana.net/collect/1dbc9c5d150535e585bd1d9fe3169c9a"

ask() {
  printf '%s' "$1" >&2
  read -r answer || answer=""
  printf '%s' "$answer"
}

ask_secret() {
  printf '%s' "$1" >&2
  stty -echo 2>/dev/null || true
  read -r answer || answer=""
  stty echo 2>/dev/null || true
  printf '\n' >&2
  printf '%s' "$answer"
}

get_var() {
  sed -n "s/^$2=//p" "$1" | tail -n 1
}

set_var() {
  tmp="$1.tmp.$$"
  KEY="$2" VAL="$3" awk '
    BEGIN { key = ENVIRON["KEY"]; val = ENVIRON["VAL"]; done = 0 }
    index($0, key "=") == 1 { print key "=" val; done = 1; next }
    { print }
    END { if (!done) print key "=" val }
  ' "$1" > "$tmp"
  cat "$tmp" > "$1"
  rm -f "$tmp"
}

is_unset() {
  case "$1" in
    "" | *"<"*) return 0 ;;
    *) return 1 ;;
  esac
}

copy_example() {
  if [ -f "$2" ]; then
    reply=$(ask "$2 already exists. Overwrite it from $1? [y/N] ")
    case "$reply" in
      y | Y | yes | YES) cp "$1" "$2"; echo "Overwrote $2" ;;
      *) echo "Keeping existing $2 and updating values in place" ;;
    esac
  else
    cp "$1" "$2"
    echo "Created $2"
  fi
}

random_secret() {
  openssl rand -hex 32 2>/dev/null || od -An -tx1 -N32 /dev/urandom | tr -d ' \n'
}

copy_example .env.example .env
copy_example client/.env.example client/.env
chmod 600 .env

set_var .env OTEL_SERVICE_NAME rent-a-ride-api
set_var .env OTEL_RESOURCE_ATTRIBUTES "service.namespace=rent-a-ride,deployment.environment.name=local"
set_var .env OTEL_EXPORTER_OTLP_PROTOCOL http/protobuf
if is_unset "$(get_var .env mongo_uri)"; then
  set_var .env mongo_uri mongodb://localhost:27017/rentaride
fi

current_endpoint=$(get_var .env OTEL_EXPORTER_OTLP_ENDPOINT)
if is_unset "$current_endpoint"; then
  endpoint=$(ask "Grafana Cloud OTLP endpoint (https://otlp-gateway-<zone>.grafana.net/otlp): ")
else
  endpoint=$(ask "Grafana Cloud OTLP endpoint [$current_endpoint]: ")
  endpoint=${endpoint:-$current_endpoint}
fi
if [ -n "$endpoint" ]; then
  set_var .env OTEL_EXPORTER_OTLP_ENDPOINT "$endpoint"
fi

instance_id=$(ask "Grafana Cloud instance ID (Enter keeps the current header): ")
if [ -n "$instance_id" ]; then
  token=$(ask_secret "Grafana Cloud access policy token (input hidden): ")
  if [ -n "$token" ]; then
    auth=$(printf '%s:%s' "$instance_id" "$token" | base64 | tr -d '\n')
    set_var .env OTEL_EXPORTER_OTLP_HEADERS "Authorization=Basic%20$auth"
    echo "OTLP Authorization header written to .env"
  fi
fi
unset token auth

for name in ACCESS_TOKEN REFRESH_TOKEN; do
  if is_unset "$(get_var .env "$name")"; then
    set_var .env "$name" "$(random_secret)"
    echo "Generated a random dev value for $name"
  fi
done

razorpay_key=$(ask "Razorpay test key ID (Enter skips): ")
if [ -n "$razorpay_key" ]; then
  set_var .env RAZORPAY_KEY_ID "$razorpay_key"
  razorpay_secret=$(ask_secret "Razorpay test key secret (input hidden): ")
  if [ -n "$razorpay_secret" ]; then
    set_var .env RAZORPAY_SECRET "$razorpay_secret"
  fi
  unset razorpay_secret
fi

set_var client/.env VITE_FARO_URL "$FARO_URL"
if is_unset "$(get_var client/.env VITE_FARO_ENVIRONMENT)"; then
  set_var client/.env VITE_FARO_ENVIRONMENT local
fi

LOCAL_API_URL="http://localhost:3000"
current_api_url=$(get_var client/.env VITE_PRODUCTION_BACKEND_URL)
if is_unset "$current_api_url"; then
  set_var client/.env VITE_PRODUCTION_BACKEND_URL "$LOCAL_API_URL"
elif [ "$current_api_url" != "$LOCAL_API_URL" ]; then
  reply=$(ask "client/.env has VITE_PRODUCTION_BACKEND_URL=$current_api_url. Replace with $LOCAL_API_URL? [y/N] ")
  case "$reply" in
    y | Y | yes | YES) set_var client/.env VITE_PRODUCTION_BACKEND_URL "$LOCAL_API_URL" ;;
    *) echo "Keeping VITE_PRODUCTION_BACKEND_URL=$current_api_url" ;;
  esac
fi

if git check-ignore -q .env && git check-ignore -q client/.env; then
  echo ".env and client/.env are gitignored"
else
  echo "WARNING: .env or client/.env is not gitignored; do not commit them" >&2
  exit 1
fi

echo "Done. Next: npm run demo"
