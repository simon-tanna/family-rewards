// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/**
 * @title MetadataBuilder
 * @notice Utility for building on-chain JSON metadata for NFTs
 */
library MetadataBuilder {
    using Strings for uint256;
    using Strings for uint32;

    /**
     * @notice Builds a data URI for NFT metadata
     * @param name Token name
     * @param description Token description
     * @param imageBase64 Base64-encoded image data (without data URI prefix)
     * @return The complete data URI (data:application/json;base64,...)
     */
    function buildTokenURI(
        string memory name,
        string memory description,
        string memory imageBase64
    ) internal pure returns (string memory) {
        bytes memory json = abi.encodePacked(
            '{"name":"',
            _escapeJson(name),
            '",',
            '"description":"',
            _escapeJson(description),
            '",',
            '"image":"data:image/png;base64,',
            imageBase64,
            '"}'
        );

        return
            string(
                abi.encodePacked(
                    "data:application/json;base64,",
                    Base64.encode(json)
                )
            );
    }

    /**
     * @notice Builds a data URI with additional attributes
     * @param name Token name
     * @param description Token description
     * @param imageBase64 Base64-encoded image data
     * @param attributes JSON array string of attributes
     * @return The complete data URI
     */
    function buildTokenURIWithAttributes(
        string memory name,
        string memory description,
        string memory imageBase64,
        string memory attributes
    ) internal pure returns (string memory) {
        bytes memory json = abi.encodePacked(
            '{"name":"',
            _escapeJson(name),
            '",',
            '"description":"',
            _escapeJson(description),
            '",',
            '"image":"data:image/png;base64,',
            imageBase64,
            '",',
            '"attributes":',
            attributes,
            "}"
        );

        return
            string(
                abi.encodePacked(
                    "data:application/json;base64,",
                    Base64.encode(json)
                )
            );
    }

    /**
     * @notice Builds a numeric attribute
     * @param traitType The trait type name
     * @param value The numeric value
     * @return JSON object string
     */
    function buildNumericAttribute(
        string memory traitType,
        uint256 value
    ) internal pure returns (string memory) {
        return
            string(
                abi.encodePacked(
                    '{"trait_type":"',
                    traitType,
                    '","value":',
                    value.toString(),
                    "}"
                )
            );
    }

    /**
     * @notice Builds a string attribute
     * @param traitType The trait type name
     * @param value The string value
     * @return JSON object string
     */
    function buildStringAttribute(
        string memory traitType,
        string memory value
    ) internal pure returns (string memory) {
        return
            string(
                abi.encodePacked(
                    '{"trait_type":"',
                    traitType,
                    '","value":"',
                    _escapeJson(value),
                    '"}'
                )
            );
    }

    /**
     * @notice Validates that a string contains no control characters (< 0x20)
     * @dev Control characters should be rejected at entry points rather than escaped
     *      to prevent data loss. Call this function on user inputs before storing.
     * @param s The string to validate
     * @return True if string is valid (no control chars), false otherwise
     */
    function hasNoControlCharacters(
        string memory s
    ) internal pure returns (bool) {
        bytes memory b = bytes(s);
        for (uint256 i = 0; i < b.length; i++) {
            if (uint8(b[i]) < 0x20) {
                return false;
            }
        }
        return true;
    }

    /**
     * @notice Escapes special characters in JSON strings
     * @dev Escapes: " \ \n \r \t. Other control characters (< 0x20) are skipped.
     *      IMPORTANT: Strings should be pre-validated using hasNoControlCharacters()
     *      at contract entry points to prevent silent data loss from skipped characters.
     * @param s The string to escape
     * @return The escaped string safe for JSON inclusion
     */
    function _escapeJson(string memory s) private pure returns (string memory) {
        bytes memory input = bytes(s);
        uint256 inputLen = input.length;

        if (inputLen == 0) {
            return s;
        }

        // First pass: count extra bytes needed and check if escaping is required
        uint256 extraBytes = 0;
        uint256 skipCount = 0;

        for (uint256 i = 0; i < inputLen; i++) {
            bytes1 char = input[i];
            if (char == '"' || char == '\\') {
                // These need one extra byte: " -> \" and \ -> \\
                extraBytes++;
            } else if (char == '\n' || char == '\r' || char == '\t') {
                // These need one extra byte: actual char -> two char escape sequence
                extraBytes++;
            } else if (uint8(char) < 0x20) {
                // Other control characters: skip them
                skipCount++;
            }
        }

        // Gas optimization: if no escaping needed, return original
        if (extraBytes == 0 && skipCount == 0) {
            return s;
        }

        // Second pass: build escaped string
        uint256 outputLen = inputLen + extraBytes - skipCount;
        bytes memory output = new bytes(outputLen);
        uint256 outputIdx = 0;

        for (uint256 i = 0; i < inputLen; i++) {
            bytes1 char = input[i];

            if (char == '"') {
                output[outputIdx++] = '\\';
                output[outputIdx++] = '"';
            } else if (char == '\\') {
                output[outputIdx++] = '\\';
                output[outputIdx++] = '\\';
            } else if (char == '\n') {
                output[outputIdx++] = '\\';
                output[outputIdx++] = 'n';
            } else if (char == '\r') {
                output[outputIdx++] = '\\';
                output[outputIdx++] = 'r';
            } else if (char == '\t') {
                output[outputIdx++] = '\\';
                output[outputIdx++] = 't';
            } else if (uint8(char) >= 0x20) {
                // Normal printable character
                output[outputIdx++] = char;
            }
            // else: skip control characters < 0x20
        }

        return string(output);
    }
}
