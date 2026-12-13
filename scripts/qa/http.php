<?php
declare(strict_types=1);

final class ContractFailure extends RuntimeException {}

function expectThat(bool $condition, string $message): void
{
    if (!$condition) throw new ContractFailure($message);
}

final class ContractHttp
{
    public array $trace = [];

    public function __construct(private string $base) {}

    public function request(string $method, string $path, int $expected, ?string $token = null, ?array $body = null, ?string $tenant = null): array
    {
        $headers = ['Accept: application/json', 'X-Client-Type: web'];
        if ($token !== null) $headers[] = 'Authorization: Bearer ' . $token;
        if ($tenant !== null) $headers[] = 'X-Tenant: ' . $tenant;

        $responseHeaders = [];
        $curl = curl_init($this->base . $path);
        curl_setopt_array($curl, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_TIMEOUT => 15,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROXY => '',
            CURLOPT_HEADERFUNCTION => static function ($curl, string $header) use (&$responseHeaders): int {
                if (str_contains($header, ':')) {
                    [$key, $value] = explode(':', $header, 2);
                    $responseHeaders[strtolower($key)] = trim($value);
                }
                return strlen($header);
            },
        ]);
        if ($body !== null) {
            $multipart = ($body['file'] ?? null) instanceof CURLFile;
            if ($multipart) {
                curl_setopt($curl, CURLOPT_POSTFIELDS, $body);
            } else {
                $headers[] = 'Content-Type: application/json';
                curl_setopt($curl, CURLOPT_POSTFIELDS, json_encode($body, JSON_THROW_ON_ERROR));
            }
        }
        curl_setopt($curl, CURLOPT_HTTPHEADER, $headers);
        $raw = curl_exec($curl);
        $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        $error = curl_errno($curl);
        unset($curl);

        $label = "$method $path";
        $this->trace[] = ['request' => $label, 'expected_status' => $expected, 'actual_status' => $status];
        expectThat(is_string($raw), "$label failed to connect (cURL $error).");
        expectThat($status === $expected, "$label returned HTTP $status, expected $expected.");
        return ['headers' => $responseHeaders, 'body' => $raw];
    }

    public function json(string $method, string $path, int $expected, ?string $token = null, ?array $body = null, ?string $tenant = null): mixed
    {
        $response = $this->request($method, $path, $expected, $token, $body, $tenant);
        $label = "$method $path";
        $data = $this->decode($response, $label);
        $success = $expected < 400;
        expectThat(($data['success'] ?? null) === $success && is_string($data['message'] ?? null) && $data['message'] !== '',
            "$label has an invalid response envelope.");
        expectThat(array_key_exists('data', $data) === $success, "$label has an invalid response data field.");
        return $data['data'] ?? null;
    }

    public function decode(array $response, string $label): array
    {
        expectThat(str_starts_with($response['headers']['content-type'] ?? '', 'application/json'), "$label did not return JSON.");
        $data = json_decode($response['body'], true);
        expectThat(is_array($data) && !array_is_list($data), "$label did not return a JSON object.");
        return $data;
    }
}
