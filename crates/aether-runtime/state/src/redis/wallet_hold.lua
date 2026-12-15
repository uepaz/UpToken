-- Keep the amount as decimal digits, and use Redis time across gateway nodes.
local key, action, token = KEYS[1], ARGV[1], ARGV[2]
if action == 'release' then return redis.call('HDEL', key, token) end
local now = tonumber(redis.call('TIME')[1])
local ttl = tonumber(ARGV[5])
local remaining = tonumber(ARGV[4])
local amount = ARGV[3]
local entries = redis.call('HGETALL', key)
local present = false
local has_other_hold = false
for i = 1, #entries, 2 do
    local id = entries[i]
    local until_s, value = string.match(entries[i+1], '^(%d+):(%d+)$')
    if tonumber(until_s) <= now then
        redis.call('HDEL', key, id)
    elseif id == token then
        present = true
        if action == 'renew' then amount = value end
    else
        has_other_hold = true
        remaining = remaining - tonumber(value)
    end
end
if action == 'renew' and not present then return 0 end
local first_estimate = action == 'estimate' and not has_other_hold and remaining > 0
if action ~= 'renew' and not first_estimate and remaining < tonumber(amount) then return 0 end
redis.call('HSET', key, token, (now + ttl) .. ':' .. amount)
redis.call('EXPIRE', key, ttl)
return 1
