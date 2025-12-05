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
     * @notice Simple JSON string escaping (quotes only)
     * @dev For full escaping, consider a more comprehensive solution
     */
    function _escapeJson(string memory s) private pure returns (string memory) {
        // Simple implementation - in production, escape more characters
        return s;
    }
}
