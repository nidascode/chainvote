// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title VotingSystem
/// @notice Multi-election voting with an admin-managed voter registry.
///         One registered wallet = one vote per election, enforced on-chain.
/// @dev Votes are transparent: anyone can see which wallet voted for which
///      candidate. This contract guarantees integrity, not ballot secrecy.
contract VotingSystem {
    struct Candidate {
        string name;
        uint256 voteCount;
    }

    struct Election {
        string title;
        string description;
        uint64 startTime;
        uint64 endTime;
        uint256 totalVotes;
    }

    uint256 public constant MAX_CANDIDATES = 50;

    address public owner;
    mapping(address => bool) public admins;

    mapping(address => bool) public isRegisteredVoter;
    uint256 public voterCount;

    Election[] private _elections;
    mapping(uint256 => Candidate[]) private _candidates;
    mapping(uint256 => mapping(address => bool)) public hasVoted;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event AdminUpdated(address indexed account, bool isAdmin);
    event VoterRegistered(address indexed voter);
    event VoterRevoked(address indexed voter);
    event ElectionCreated(uint256 indexed electionId, string title, uint64 startTime, uint64 endTime);
    event VoteCast(uint256 indexed electionId, address indexed voter, uint256 indexed candidateId);

    error NotOwner();
    error NotAdmin();
    error ZeroAddress();
    error InvalidTimeRange();
    error InvalidCandidateCount();
    error EmptyName();
    error ElectionNotFound();
    error ElectionNotStarted();
    error ElectionEnded();
    error NotRegisteredVoter();
    error AlreadyVoted();
    error InvalidCandidate();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAdmin() {
        if (!admins[msg.sender]) revert NotAdmin();
        _;
    }

    modifier electionExists(uint256 electionId) {
        if (electionId >= _elections.length) revert ElectionNotFound();
        _;
    }

    constructor() {
        owner = msg.sender;
        admins[msg.sender] = true;
        emit OwnershipTransferred(address(0), msg.sender);
        emit AdminUpdated(msg.sender, true);
    }

    // ───────────── Roles ─────────────

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    function setAdmin(address account, bool isAdmin) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        admins[account] = isAdmin;
        emit AdminUpdated(account, isAdmin);
    }

    // ───────────── Voter registry ─────────────

    function registerVoter(address voter) external onlyAdmin {
        _registerVoter(voter);
    }

    function registerVoters(address[] calldata voters) external onlyAdmin {
        for (uint256 i = 0; i < voters.length; i++) {
            _registerVoter(voters[i]);
        }
    }

    /// @notice Removes a voter from the registry. Votes already cast stay counted.
    function revokeVoter(address voter) external onlyAdmin {
        if (!isRegisteredVoter[voter]) return;
        isRegisteredVoter[voter] = false;
        voterCount -= 1;
        emit VoterRevoked(voter);
    }

    function _registerVoter(address voter) private {
        if (voter == address(0)) revert ZeroAddress();
        if (isRegisteredVoter[voter]) return; // idempotent, so batches never fail on duplicates
        isRegisteredVoter[voter] = true;
        voterCount += 1;
        emit VoterRegistered(voter);
    }

    // ───────────── Elections ─────────────

    /// @notice Creates an election. Candidates and times are fixed once created.
    function createElection(
        string calldata title,
        string calldata description,
        uint64 startTime,
        uint64 endTime,
        string[] calldata candidateNames
    ) external onlyAdmin returns (uint256 electionId) {
        if (bytes(title).length == 0) revert EmptyName();
        if (startTime >= endTime || endTime <= block.timestamp) revert InvalidTimeRange();
        if (candidateNames.length < 2 || candidateNames.length > MAX_CANDIDATES) {
            revert InvalidCandidateCount();
        }

        electionId = _elections.length;
        _elections.push(
            Election({
                title: title,
                description: description,
                startTime: startTime,
                endTime: endTime,
                totalVotes: 0
            })
        );

        Candidate[] storage list = _candidates[electionId];
        for (uint256 i = 0; i < candidateNames.length; i++) {
            if (bytes(candidateNames[i]).length == 0) revert EmptyName();
            list.push(Candidate({name: candidateNames[i], voteCount: 0}));
        }

        emit ElectionCreated(electionId, title, startTime, endTime);
    }

    function vote(uint256 electionId, uint256 candidateId) external electionExists(electionId) {
        if (!isRegisteredVoter[msg.sender]) revert NotRegisteredVoter();

        Election storage election = _elections[electionId];
        if (block.timestamp < election.startTime) revert ElectionNotStarted();
        if (block.timestamp >= election.endTime) revert ElectionEnded();
        if (hasVoted[electionId][msg.sender]) revert AlreadyVoted();

        Candidate[] storage list = _candidates[electionId];
        if (candidateId >= list.length) revert InvalidCandidate();

        hasVoted[electionId][msg.sender] = true;
        list[candidateId].voteCount += 1;
        election.totalVotes += 1;

        emit VoteCast(electionId, msg.sender, candidateId);
    }

    // ───────────── Views ─────────────

    function electionCount() external view returns (uint256) {
        return _elections.length;
    }

    function getElection(uint256 electionId)
        external
        view
        electionExists(electionId)
        returns (
            string memory title,
            string memory description,
            uint64 startTime,
            uint64 endTime,
            uint256 totalVotes,
            uint256 candidateCount
        )
    {
        Election storage e = _elections[electionId];
        return (e.title, e.description, e.startTime, e.endTime, e.totalVotes, _candidates[electionId].length);
    }

    function getCandidates(uint256 electionId)
        external
        view
        electionExists(electionId)
        returns (Candidate[] memory)
    {
        return _candidates[electionId];
    }

    /// @notice Ids of the candidate(s) with the most votes. More than one id means a tie;
    ///         an empty array means nobody has voted. Provisional until the election ends.
    function getLeaders(uint256 electionId)
        external
        view
        electionExists(electionId)
        returns (uint256[] memory leaders)
    {
        Candidate[] storage list = _candidates[electionId];
        uint256 best = 0;
        uint256 count = 0;
        for (uint256 i = 0; i < list.length; i++) {
            uint256 votes = list[i].voteCount;
            if (votes > best) {
                best = votes;
                count = 1;
            } else if (votes == best && best != 0) {
                count += 1;
            }
        }

        leaders = new uint256[](count);
        uint256 j = 0;
        for (uint256 i = 0; i < list.length && j < count; i++) {
            if (list[i].voteCount == best) {
                leaders[j++] = i;
            }
        }
    }
}
